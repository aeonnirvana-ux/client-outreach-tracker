from __future__ import annotations

from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

DemoAppOption = Literal[
    "Northstar-HR",
    "Kestrel HR",
    "Both (US + India)",
    "Health Tracker",
    "Other",
]

ClientStatus = Literal[
    "Client Logged",
    "Drafted",
    "Scheduled",
    "Sent",
    "Followed Up",
    "Replied",
    "Demo Booked",
    "Proposal Sent",
    "Accepted",
    "Declined",
]

PaymentStatus = Literal[
    "Unpaid",
    "Deposit Paid",
    "Partially Paid",
    "Paid in Full",
]

OutreachChannel = Literal["email", "linkedin"]
FollowupStage = Literal["", "primary", "secondary"]
FollowupStatus = Literal["", "Drafted", "Scheduled", "Sent"]


class ClientCreate(BaseModel):
    client_name: str = Field(..., min_length=1, max_length=200)
    client_email: str = Field(default="", max_length=254)
    cc_email: str = Field(default="", max_length=500)
    bcc_email: str = Field(default="", max_length=500)
    company_name: str = Field(..., min_length=1, max_length=200)
    demo_app_sent: DemoAppOption = "Northstar-HR"
    date_sent: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    status: ClientStatus = "Client Logged"
    notes: str = Field(default="", max_length=5000)
    plan_scope: str = Field(default="", max_length=2000)
    deal_value_usd: Optional[float] = Field(default=None, ge=0)
    payment_split: str = Field(default="", max_length=200)
    monthly_retainer_usd: Optional[float] = Field(default=None, ge=0)
    payment_status: PaymentStatus = "Unpaid"
    scheduled_email_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    scheduled_email_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    batch_id: Optional[int] = None
    channel: OutreachChannel = "email"
    linkedin_url: str = Field(default="", max_length=500)

    @field_validator("scheduled_email_date", "scheduled_email_time", mode="before")
    @classmethod
    def _empty_to_none(cls, v: object) -> object:
        if v == "":
            return None
        return v


class ClientUpdate(BaseModel):
    client_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    client_email: Optional[str] = Field(default=None, max_length=254)
    cc_email: Optional[str] = Field(default=None, max_length=500)
    bcc_email: Optional[str] = Field(default=None, max_length=500)
    company_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    demo_app_sent: Optional[DemoAppOption] = None
    date_sent: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    status: Optional[ClientStatus] = None
    notes: Optional[str] = Field(default=None, max_length=5000)
    plan_scope: Optional[str] = Field(default=None, max_length=2000)
    deal_value_usd: Optional[float] = Field(default=None, ge=0)
    payment_split: Optional[str] = Field(default=None, max_length=200)
    monthly_retainer_usd: Optional[float] = Field(default=None, ge=0)
    payment_status: Optional[PaymentStatus] = None
    scheduled_email_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    scheduled_email_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    batch_id: Optional[int] = None
    channel: Optional[OutreachChannel] = None
    linkedin_url: Optional[str] = Field(default=None, max_length=500)
    is_archived: Optional[bool] = None
    followup_stage: Optional[FollowupStage] = None
    followup_status: Optional[FollowupStatus] = None
    followup_scheduled_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    followup_scheduled_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    email_draft_subject: Optional[str] = Field(default=None, max_length=500)
    email_draft_body: Optional[str] = Field(default=None, max_length=20000)
    followup_draft_subject: Optional[str] = Field(default=None, max_length=500)
    followup_draft_body: Optional[str] = Field(default=None, max_length=20000)

    @field_validator(
        "scheduled_email_date",
        "scheduled_email_time",
        "followup_scheduled_date",
        "followup_scheduled_time",
        mode="before",
    )
    @classmethod
    def _empty_to_none(cls, v: object) -> object:
        if v == "":
            return None
        return v


class ClientOut(BaseModel):
    id: int
    client_name: str
    client_email: str
    cc_email: str = ""
    bcc_email: str = ""
    company_name: str
    demo_app_sent: str
    date_sent: str
    status: str
    notes: str
    plan_scope: str
    deal_value_usd: Optional[float]
    payment_split: str
    monthly_retainer_usd: Optional[float]
    payment_status: str
    pdf_filename: Optional[str]
    pdf_original_name: Optional[str]
    pdf_uploaded_at: Optional[str]
    scheduled_email_date: Optional[str] = None
    scheduled_email_time: Optional[str] = None
    email_sent_at: Optional[str] = None
    email_replied_at: Optional[str] = None
    gmail_sync_status: Optional[str] = None
    gmail_last_synced_at: Optional[str] = None
    batch_id: Optional[int] = None
    batch_name: Optional[str] = None
    channel: str = "email"
    linkedin_url: str = ""
    is_archived: bool = False
    archived_at: Optional[str] = None
    followup_stage: str = ""
    followup_status: str = ""
    followup_scheduled_date: Optional[str] = None
    followup_scheduled_time: Optional[str] = None
    email_draft_subject: str = ""
    email_draft_body: str = ""
    followup_draft_subject: str = ""
    followup_draft_body: str = ""
    created_at: str
    updated_at: str


class EmailVerificationUpdate(BaseModel):
    verified: List[str] = Field(default_factory=list)
    unverified: List[str] = Field(default_factory=list)
    clear: List[str] = Field(default_factory=list)


class BatchCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)


class BatchUpdate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)


class BatchOut(BaseModel):
    id: int
    name: str
    client_count: int = 0
    created_at: str


class BulkMoveRequest(BaseModel):
    client_ids: List[int] = Field(..., min_length=1)
    target_batch_id: int


class BulkDeleteRequest(BaseModel):
    client_ids: List[int] = Field(..., min_length=1)


class BulkUpdateItem(ClientUpdate):
    id: int


class BulkUpdateRequest(BaseModel):
    items: List[BulkUpdateItem] = Field(..., min_length=1)


class GmailSyncItem(BaseModel):
    client_id: int
    gmail_state: Literal["Replied", "Followed Up", "Sent", "Scheduled", "Drafted", "None"]
    sent_at: Optional[str] = None
    replied_at: Optional[str] = None
    scheduled_date: Optional[str] = None
    scheduled_time: Optional[str] = None


class GmailSyncPayload(BaseModel):
    items: List[GmailSyncItem]


class VaultLinkCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    category: Literal["demo", "youtube", "gmail", "linkedin", "other"] = "other"
    url: str = Field(default="", max_length=1000)
    notes: str = Field(default="", max_length=500)
    image_url: str = Field(default="", max_length=1000)


class VaultLinkUpdate(BaseModel):
    label: Optional[str] = Field(default=None, min_length=1, max_length=120)
    category: Optional[Literal["demo", "youtube", "gmail", "linkedin", "other"]] = None
    url: Optional[str] = Field(default=None, max_length=1000)
    notes: Optional[str] = Field(default=None, max_length=500)
    image_url: Optional[str] = Field(default=None, max_length=1000)


class VaultFolderUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=300)


class VaultFolderLinkCreate(BaseModel):
    url: str = Field(..., min_length=1, max_length=2000)
    title: str = Field(default="", max_length=200)


class AuthPasswordRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)
