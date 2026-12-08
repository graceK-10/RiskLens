import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import rate_limit
from app.core.security import get_current_user, require_roles
from app.db.session import get_db
from app.models.document import Document, DocumentChunk
from app.models.risk import IdentifiedRisk, RiskMitigationAction, RiskRegisterEntry
from app.models.user import User
from app.schemas.risk import (
    AnalyzeDocumentResponse,
    ApproveFindingRequest,
    ApproveFindingResponse,
    ComplianceFramework,
    IdentifiedRiskListResponse,
    IdentifiedRiskResponse,
    MitigationActionCreateRequest,
    MitigationActionListResponse,
    MitigationActionResponse,
    MitigationActionUpdateRequest,
    RejectFindingRequest,
    RiskCategory,
    RiskCitationResponse,
    RiskRegisterCreateRequest,
    RiskRegisterListResponse,
    RiskRegisterResponse,
    RiskRegisterUpdateRequest,
    RiskStatus,
)
from app.services.audit import record_audit_log
from app.services.risk_analyzer import RiskAnalyzerService, get_risk_analyzer_service
from app.services.risk_scoring import calculate_risk_scores

router = APIRouter()


def _to_finding_response(finding: IdentifiedRisk) -> IdentifiedRiskResponse:
    suggested_scores = calculate_risk_scores(
        likelihood=finding.suggested_likelihood,
        impact=finding.suggested_impact,
        control_effectiveness=1,
    )
    return IdentifiedRiskResponse(
        id=finding.id,
        org_id=finding.org_id,
        document_id=finding.document_id,
        created_by=finding.created_by,
        title=finding.title,
        description=finding.description,
        category=finding.category,
        framework=finding.framework,
        framework_reference=finding.framework_reference,
        finding_type=finding.finding_type,
        suggested_likelihood=finding.suggested_likelihood,
        suggested_impact=finding.suggested_impact,
        suggested_inherent_score=suggested_scores.inherent_score,
        suggested_inherent_rating=suggested_scores.inherent_rating,
        suggested_mitigation=finding.suggested_mitigation,
        reasoning=finding.reasoning,
        citations=[RiskCitationResponse.model_validate(c) for c in (finding.citations or [])],
        review_status=finding.review_status,
        review_notes=finding.review_notes,
        reviewed_by=finding.reviewed_by,
        reviewed_at=finding.reviewed_at,
        created_at=finding.created_at,
    )


def _to_register_response(entry: RiskRegisterEntry) -> RiskRegisterResponse:
    return RiskRegisterResponse(
        id=entry.id,
        org_id=entry.org_id,
        source_finding_id=entry.source_finding_id,
        document_id=entry.document_id,
        title=entry.title,
        description=entry.description,
        category=entry.category,
        framework=entry.framework,
        framework_reference=entry.framework_reference,
        likelihood=entry.likelihood,
        impact=entry.impact,
        inherent_score=entry.inherent_score,
        inherent_rating=entry.inherent_rating,
        existing_controls=entry.existing_controls,
        control_effectiveness=entry.control_effectiveness,
        residual_score=entry.residual_score,
        residual_rating=entry.residual_rating,
        recommended_mitigation=entry.recommended_mitigation,
        citations=[RiskCitationResponse.model_validate(c) for c in (entry.citations or [])],
        status=entry.status,
        owner_id=entry.owner_id,
        approved_by=entry.approved_by,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


@router.post(
    "/analyze/{document_id}",
    response_model=AnalyzeDocumentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(max_requests=15, window_seconds=60, scope="risk_analyze"))],
)
async def analyze_document_risks(
    document_id: uuid.UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
    analyzer: Annotated[RiskAnalyzerService, Depends(get_risk_analyzer_service)],
    framework: Annotated[ComplianceFramework, Query()] = "general_grc",
) -> AnalyzeDocumentResponse:
    """Run AI risk identification on an uploaded document and stage findings for review."""
    document = (
        await db.execute(
            select(Document).where(
                Document.id == document_id,
                Document.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    chunks = (
        await db.execute(
            select(DocumentChunk)
            .where(
                DocumentChunk.document_id == document.id,
                DocumentChunk.org_id == current_user.org_id,
            )
            .order_by(DocumentChunk.chunk_index.asc())
        )
    ).scalars().all()

    analyzed = await analyzer.analyze_document(
        document=document,
        chunks=list(chunks),
        framework=framework,
    )

    created_findings: list[IdentifiedRisk] = []
    for item in analyzed:
        finding = IdentifiedRisk(
            org_id=current_user.org_id,
            document_id=document.id,
            created_by=current_user.id,
            title=item.title,
            description=item.description,
            category=item.category,
            framework=item.framework,
            framework_reference=item.framework_reference,
            finding_type=item.finding_type,
            suggested_likelihood=item.suggested_likelihood,
            suggested_impact=item.suggested_impact,
            suggested_mitigation=item.suggested_mitigation,
            reasoning=item.reasoning,
            citations=item.citations,
            review_status="pending",
        )
        db.add(finding)
        created_findings.append(finding)

    await db.flush()

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="document.risk_analyzed",
        resource_type="document",
        resource_id=str(document.id),
        details={
            "filename": document.filename,
            "framework": framework,
            "findings_created": len(created_findings),
        },
        ip_address=client_ip,
    )
    await db.commit()
    for finding in created_findings:
        await db.refresh(finding)

    return AnalyzeDocumentResponse(
        document_id=document.id,
        filename=document.filename,
        framework=framework,
        findings_created=len(created_findings),
        findings=[_to_finding_response(f) for f in created_findings],
    )


@router.get("/findings", response_model=IdentifiedRiskListResponse)
async def list_identified_risks(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    review_status: Annotated[
        Literal["pending", "approved", "rejected"] | None,
        Query(),
    ] = None,
    document_id: Annotated[uuid.UUID | None, Query()] = None,
    framework: Annotated[ComplianceFramework | None, Query()] = None,
) -> IdentifiedRiskListResponse:
    """List AI-identified risk findings scoped to the authenticated user's organisation."""
    stmt = select(IdentifiedRisk).where(IdentifiedRisk.org_id == current_user.org_id)
    if review_status is not None:
        stmt = stmt.where(IdentifiedRisk.review_status == review_status)
    if document_id is not None:
        stmt = stmt.where(IdentifiedRisk.document_id == document_id)
    if framework is not None:
        stmt = stmt.where(IdentifiedRisk.framework == framework)
    stmt = stmt.order_by(IdentifiedRisk.created_at.desc())

    findings = (await db.execute(stmt)).scalars().all()
    items = [_to_finding_response(f) for f in findings]
    return IdentifiedRiskListResponse(items=items, total=len(items))


@router.post("/findings/{finding_id}/approve", response_model=ApproveFindingResponse)
async def approve_finding(
    finding_id: uuid.UUID,
    payload: ApproveFindingRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ApproveFindingResponse:
    """Approve an AI finding, compute deterministic scores, and add it to the risk register."""
    finding = (
        await db.execute(
            select(IdentifiedRisk).where(
                IdentifiedRisk.id == finding_id,
                IdentifiedRisk.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if finding is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Identified risk finding not found.",
        )
    if finding.review_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Finding has already been {finding.review_status}.",
        )

    likelihood = payload.likelihood or finding.suggested_likelihood
    impact = payload.impact or finding.suggested_impact
    scores = calculate_risk_scores(
        likelihood=likelihood,
        impact=impact,
        control_effectiveness=payload.control_effectiveness,
    )

    now = datetime.now(UTC)
    finding.review_status = "approved"
    finding.review_notes = payload.review_notes.strip() if payload.review_notes else None
    finding.reviewed_by = current_user.id
    finding.reviewed_at = now

    register_entry = RiskRegisterEntry(
        org_id=current_user.org_id,
        source_finding_id=finding.id,
        document_id=finding.document_id,
        title=(payload.title.strip() if payload.title else finding.title),
        description=(payload.description.strip() if payload.description else finding.description),
        category=payload.category or finding.category,
        framework=payload.framework or finding.framework,
        framework_reference=(
            (payload.framework_reference.strip() or None)
            if payload.framework_reference is not None
            else finding.framework_reference
        ),
        likelihood=scores.likelihood,
        impact=scores.impact,
        inherent_score=scores.inherent_score,
        inherent_rating=scores.inherent_rating,
        existing_controls=(
            payload.existing_controls.strip() if payload.existing_controls else None
        ),
        control_effectiveness=scores.control_effectiveness,
        residual_score=scores.residual_score,
        residual_rating=scores.residual_rating,
        recommended_mitigation=(
            payload.recommended_mitigation.strip()
            if payload.recommended_mitigation
            else finding.suggested_mitigation
        ),
        citations=finding.citations or [],
        status="open",
        owner_id=current_user.id,
        approved_by=current_user.id,
    )
    db.add(register_entry)
    await db.flush()

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="risk_finding.approved",
        resource_type="risk_register",
        resource_id=str(register_entry.id),
        details={
            "source_finding_id": str(finding.id),
            "inherent_score": scores.inherent_score,
            "inherent_rating": scores.inherent_rating,
            "residual_score": scores.residual_score,
            "residual_rating": scores.residual_rating,
        },
        ip_address=client_ip,
    )
    await db.commit()
    await db.refresh(finding)
    await db.refresh(register_entry)

    return ApproveFindingResponse(
        finding=_to_finding_response(finding),
        risk_entry=_to_register_response(register_entry),
    )


@router.post("/findings/{finding_id}/reject", response_model=IdentifiedRiskResponse)
async def reject_finding(
    finding_id: uuid.UUID,
    payload: RejectFindingRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IdentifiedRiskResponse:
    """Reject an AI-identified risk finding without promoting it to the risk register."""
    finding = (
        await db.execute(
            select(IdentifiedRisk).where(
                IdentifiedRisk.id == finding_id,
                IdentifiedRisk.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if finding is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Identified risk finding not found.",
        )
    if finding.review_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Finding has already been {finding.review_status}.",
        )

    finding.review_status = "rejected"
    finding.review_notes = payload.review_notes.strip() if payload.review_notes else None
    finding.reviewed_by = current_user.id
    finding.reviewed_at = datetime.now(UTC)

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="risk_finding.rejected",
        resource_type="identified_risk",
        resource_id=str(finding.id),
        details={"review_notes": finding.review_notes},
        ip_address=client_ip,
    )
    await db.commit()
    await db.refresh(finding)

    return _to_finding_response(finding)


def _to_action_response(action: RiskMitigationAction) -> MitigationActionResponse:
    return MitigationActionResponse(
        id=action.id,
        org_id=action.org_id,
        risk_id=action.risk_id,
        title=action.title,
        description=action.description,
        owner_id=action.owner_id,
        due_date=action.due_date,
        status=action.status,
        completed_at=action.completed_at,
        created_at=action.created_at,
    )


@router.get("/register", response_model=RiskRegisterListResponse)
async def list_risk_register(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    risk_status: Annotated[RiskStatus | None, Query(alias="status")] = None,
    category: Annotated[RiskCategory | None, Query()] = None,
    residual_rating: Annotated[Literal["low", "medium", "high", "critical"] | None, Query()] = None,
    framework: Annotated[ComplianceFramework | None, Query()] = None,
) -> RiskRegisterListResponse:
    """List official risk register entries scoped strictly to the user's organisation."""
    stmt = select(RiskRegisterEntry).where(RiskRegisterEntry.org_id == current_user.org_id)
    if risk_status is not None:
        stmt = stmt.where(RiskRegisterEntry.status == risk_status)
    if category is not None:
        stmt = stmt.where(RiskRegisterEntry.category == category)
    if residual_rating is not None:
        stmt = stmt.where(RiskRegisterEntry.residual_rating == residual_rating)
    if framework is not None:
        stmt = stmt.where(RiskRegisterEntry.framework == framework)

    stmt = stmt.order_by(
        RiskRegisterEntry.residual_score.desc(),
        RiskRegisterEntry.created_at.desc(),
    )
    rows = (await db.execute(stmt)).scalars().all()
    items = [_to_register_response(entry) for entry in rows]
    return RiskRegisterListResponse(items=items, total=len(items))


@router.post(
    "/register",
    response_model=RiskRegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_risk_register_entry(
    payload: RiskRegisterCreateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RiskRegisterResponse:
    """Manually create an official risk register record with deterministic scoring."""
    if payload.document_id is not None:
        doc = (
            await db.execute(
                select(Document).where(
                    Document.id == payload.document_id,
                    Document.org_id == current_user.org_id,
                )
            )
        ).scalar_one_or_none()
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Linked document not found.",
            )

    scores = calculate_risk_scores(
        likelihood=payload.likelihood,
        impact=payload.impact,
        control_effectiveness=payload.control_effectiveness,
    )

    entry = RiskRegisterEntry(
        org_id=current_user.org_id,
        document_id=payload.document_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category,
        framework=payload.framework,
        framework_reference=(
            payload.framework_reference.strip() or None
            if payload.framework_reference is not None
            else None
        ),
        likelihood=scores.likelihood,
        impact=scores.impact,
        inherent_score=scores.inherent_score,
        inherent_rating=scores.inherent_rating,
        existing_controls=(
            payload.existing_controls.strip() if payload.existing_controls else None
        ),
        control_effectiveness=scores.control_effectiveness,
        residual_score=scores.residual_score,
        residual_rating=scores.residual_rating,
        recommended_mitigation=(
            payload.recommended_mitigation.strip()
            if payload.recommended_mitigation
            else None
        ),
        citations=[],
        status="open",
        owner_id=current_user.id,
        approved_by=current_user.id,
    )
    db.add(entry)
    await db.flush()

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="risk.created",
        resource_type="risk_register",
        resource_id=str(entry.id),
        details={
            "title": entry.title,
            "inherent_score": scores.inherent_score,
            "residual_score": scores.residual_score,
        },
        ip_address=client_ip,
    )
    await db.commit()
    await db.refresh(entry)
    return _to_register_response(entry)


@router.patch("/register/{risk_id}", response_model=RiskRegisterResponse)
async def update_risk_register_entry(
    risk_id: uuid.UUID,
    payload: RiskRegisterUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RiskRegisterResponse:
    """Update a risk register record and deterministically recompute scores."""
    entry = (
        await db.execute(
            select(RiskRegisterEntry).where(
                RiskRegisterEntry.id == risk_id,
                RiskRegisterEntry.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Risk register entry not found.",
        )

    if payload.title is not None:
        entry.title = payload.title.strip()
    if payload.description is not None:
        entry.description = payload.description.strip()
    if payload.category is not None:
        entry.category = payload.category
    if payload.framework is not None:
        entry.framework = payload.framework
    if payload.framework_reference is not None:
        entry.framework_reference = payload.framework_reference.strip() or None
    if payload.existing_controls is not None:
        entry.existing_controls = payload.existing_controls.strip() or None
    if payload.recommended_mitigation is not None:
        entry.recommended_mitigation = payload.recommended_mitigation.strip() or None
    if payload.status is not None:
        entry.status = payload.status

    new_likelihood = payload.likelihood if payload.likelihood is not None else entry.likelihood
    new_impact = payload.impact if payload.impact is not None else entry.impact
    new_eff = (
        payload.control_effectiveness
        if payload.control_effectiveness is not None
        else entry.control_effectiveness
    )
    scores = calculate_risk_scores(
        likelihood=new_likelihood,
        impact=new_impact,
        control_effectiveness=new_eff,
    )
    entry.likelihood = scores.likelihood
    entry.impact = scores.impact
    entry.inherent_score = scores.inherent_score
    entry.inherent_rating = scores.inherent_rating
    entry.control_effectiveness = scores.control_effectiveness
    entry.residual_score = scores.residual_score
    entry.residual_rating = scores.residual_rating
    entry.updated_at = datetime.now(UTC)

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="risk.updated",
        resource_type="risk_register",
        resource_id=str(entry.id),
        details={
            "status": entry.status,
            "inherent_score": scores.inherent_score,
            "residual_score": scores.residual_score,
            "residual_rating": scores.residual_rating,
        },
        ip_address=client_ip,
    )
    await db.commit()
    await db.refresh(entry)
    return _to_register_response(entry)


@router.get("/register/{risk_id}/actions", response_model=MitigationActionListResponse)
async def list_mitigation_actions(
    risk_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MitigationActionListResponse:
    """List mitigation actions for a specific risk in the user's organisation."""
    entry = (
        await db.execute(
            select(RiskRegisterEntry).where(
                RiskRegisterEntry.id == risk_id,
                RiskRegisterEntry.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Risk register entry not found.",
        )

    rows = (
        await db.execute(
            select(RiskMitigationAction)
            .where(
                RiskMitigationAction.risk_id == risk_id,
                RiskMitigationAction.org_id == current_user.org_id,
            )
            .order_by(RiskMitigationAction.created_at.asc())
        )
    ).scalars().all()
    items = [_to_action_response(action) for action in rows]
    return MitigationActionListResponse(items=items, total=len(items))


@router.post(
    "/register/{risk_id}/actions",
    response_model=MitigationActionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_mitigation_action(
    risk_id: uuid.UUID,
    payload: MitigationActionCreateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MitigationActionResponse:
    """Create a mitigation action under a risk register entry."""
    entry = (
        await db.execute(
            select(RiskRegisterEntry).where(
                RiskRegisterEntry.id == risk_id,
                RiskRegisterEntry.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Risk register entry not found.",
        )

    action = RiskMitigationAction(
        org_id=current_user.org_id,
        risk_id=risk_id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        owner_id=current_user.id,
        due_date=payload.due_date,
        status="todo",
    )
    db.add(action)
    await db.flush()

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="mitigation.created",
        resource_type="risk_mitigation_action",
        resource_id=str(action.id),
        details={"risk_id": str(risk_id), "title": action.title},
        ip_address=client_ip,
    )
    await db.commit()
    await db.refresh(action)
    return _to_action_response(action)


@router.patch("/register/{risk_id}/actions/{action_id}", response_model=MitigationActionResponse)
async def update_mitigation_action(
    risk_id: uuid.UUID,
    action_id: uuid.UUID,
    payload: MitigationActionUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MitigationActionResponse:
    """Update a mitigation action and track completion timestamp."""
    action = (
        await db.execute(
            select(RiskMitigationAction).where(
                RiskMitigationAction.id == action_id,
                RiskMitigationAction.risk_id == risk_id,
                RiskMitigationAction.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if action is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mitigation action not found.",
        )

    if payload.title is not None:
        action.title = payload.title.strip()
    if payload.description is not None:
        action.description = payload.description.strip() or None
    if payload.due_date is not None:
        action.due_date = payload.due_date
    if payload.status is not None:
        action.status = payload.status
        action.completed_at = datetime.now(UTC) if payload.status == "done" else None

    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="mitigation.updated",
        resource_type="risk_mitigation_action",
        resource_id=str(action.id),
        details={"risk_id": str(risk_id), "status": action.status},
        ip_address=client_ip,
    )
    await db.commit()
    await db.refresh(action)
    return _to_action_response(action)


@router.delete(
    "/register/{risk_id}/actions/{action_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_mitigation_action(
    risk_id: uuid.UUID,
    action_id: uuid.UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_roles("admin", "analyst"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    """Delete a mitigation action from a risk register entry."""
    action = (
        await db.execute(
            select(RiskMitigationAction).where(
                RiskMitigationAction.id == action_id,
                RiskMitigationAction.risk_id == risk_id,
                RiskMitigationAction.org_id == current_user.org_id,
            )
        )
    ).scalar_one_or_none()
    if action is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mitigation action not found.",
        )

    title = action.title
    await db.delete(action)
    client_ip = request.client.host if request.client else None
    await record_audit_log(
        db,
        org_id=current_user.org_id,
        actor_id=current_user.id,
        action="mitigation.deleted",
        resource_type="risk_mitigation_action",
        resource_id=str(action_id),
        details={"risk_id": str(risk_id), "title": title},
        ip_address=client_ip,
    )
    await db.commit()
