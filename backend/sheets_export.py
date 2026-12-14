from __future__ import annotations

import io
from datetime import date
from typing import Any, List, Optional

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

FOREST_DARK = "1B5E3F"
FOREST_TEXT = "0F2E20"
MINT_BG = "D9EDE2"
MINT_SOFT = "EBF5F0"
BORDER_LIGHT = "D9E2EC"
MUTED_GRAY = "5F6368"
WHITE = "FFFFFF"

STATUS_STYLES: dict[str, tuple[str, str]] = {
    "Client Logged": ("F1F5F9", "334155"),
    "Drafted": ("F1F5F9", "475569"),
    "Scheduled": ("EDE9FE", "6D28D9"),
    "Sent": ("DBEAFE", "1D4ED8"),
    "Followed Up": ("FEF3C7", "B45309"),
    "Replied": ("CFFAFE", "0E7490"),
    "Demo Booked": ("F3E8FF", "7E22CE"),
    "Proposal Sent": ("E0E7FF", "4338CA"),
    "Accepted": ("BBF7D0", "15803D"),
    "Declined": ("FEE2E2", "B91C1C"),
}

APP_STYLES: dict[str, tuple[str, str]] = {
    "Northstar-HR": ("E0E7FF", "3730A3"),
    "Kestrel HR": ("E0F2FE", "0369A1"),
    "Both (US + India)": ("EDE9FE", "6D28D9"),
    "Health Tracker": ("D1FAE5", "047857"),
    "Other": ("F1F5F9", "334155"),
}

PAYMENT_STYLES: dict[str, tuple[str, str]] = {
    "Paid in Full": ("BBF7D0", "15803D"),
    "Partially Paid": ("DBEAFE", "1D4ED8"),
    "Deposit Paid": ("FEF3C7", "B45309"),
    "Unpaid": ("F1F5F9", "475569"),
}


def build_styled_sheets_workbook(
    clients: List[dict[str, Any]],
    compute_days_fn,
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Outreach Log"
    ws.views.sheetView[0].showGridLines = False

    thin_forest = Side(style="thin", color=FOREST_DARK)
    thin_light = Side(style="thin", color=BORDER_LIGHT)
    med_forest = Side(style="medium", color=FOREST_DARK)

    # Column widths (A through L = 12 columns)
    col_widths = {
        1: 24,  # Company Name
        2: 26,  # Client & Email
        3: 18,  # Demo App Sent
        4: 16,  # Email Scheduled
        5: 13,  # Days No Reply
        6: 16,  # Status
        7: 22,  # Plan / Scope
        8: 15,  # Deal Value ($)
        9: 18,  # Split & Retainer
        10: 15, # Payment Status
        11: 14, # Date Logged
        12: 34, # Follow-up / Notes
    }
    for col_idx, width in col_widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = width

    # Row 1: Top spacer
    ws.row_dimensions[1].height = 10

    # Row 2: Main Title
    ws.merge_cells("A2:L2")
    title_cell = ws["A2"]
    title_cell.value = "Client Outreach & Deal Tracker"
    title_cell.font = Font(name="Arial", size=18, bold=True, color=FOREST_DARK)
    title_cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[2].height = 28

    # Row 3: Subtitle
    ws.merge_cells("A3:L3")
    sub_cell = ws["A3"]
    sub_cell.value = (
        f"Automated Client Outreach, Follow-Up & Deal Pipeline · Exported {date.today().isoformat()}"
    )
    sub_cell.font = Font(name="Arial", size=9, italic=True, color=MUTED_GRAY)
    sub_cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[3].height = 16

    # Row 4: Mint Info Banner
    ws.merge_cells("A4:L4")
    banner = ws["A4"]
    banner.value = (
        "Live snapshot from Outreach & Deal Tracker. Summary KPI cards and footer totals update automatically via formulas."
    )
    banner.font = Font(name="Arial", size=9, color=FOREST_DARK)
    banner.fill = PatternFill("solid", fgColor=MINT_BG)
    banner.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[4].height = 22

    # Row 5: Spacer
    ws.row_dimensions[5].height = 8

    # Rows 6 & 7: 6 KPI Summary Cards (2 columns each across A:L)
    data_start_row = 10
    data_end_row = max(data_start_row, data_start_row + len(clients) - 1)

    kpi_cards = [
        ("A", "B", "TOTAL LOGGED", f"=COUNTA(A{data_start_row}:A{data_end_row})", "0"),
        (
            "C",
            "D",
            "AWAITING REPLY",
            f'=COUNTIF(F{data_start_row}:F{data_end_row},"Sent")+COUNTIF(F{data_start_row}:F{data_end_row},"Followed Up")+COUNTIF(F{data_start_row}:F{data_end_row},"Proposal Sent")',
            "0",
        ),
        (
            "E",
            "F",
            "OVERDUE (3D+)",
            f'=COUNTIF(E{data_start_row}:E{data_end_row},">=3")',
            "0",
        ),
        (
            "G",
            "H",
            "SCHEDULED EMAILS",
            f"=COUNTA(D{data_start_row}:D{data_end_row})",
            "0",
        ),
        (
            "I",
            "J",
            "ACCEPTED DEALS",
            f'=COUNTIF(F{data_start_row}:F{data_end_row},"Accepted")',
            "0",
        ),
        (
            "K",
            "L",
            "PIPELINE VALUE",
            f'=SUMIF(F{data_start_row}:F{data_end_row},"<>Declined",H{data_start_row}:H{data_end_row})',
            "$#,##0",
        ),
    ]

    ws.row_dimensions[6].height = 18
    ws.row_dimensions[7].height = 26

    mint_fill = PatternFill("solid", fgColor=MINT_BG)
    for start_col, end_col, label, formula, num_fmt in kpi_cards:
        ws.merge_cells(f"{start_col}6:{end_col}6")
        ws.merge_cells(f"{start_col}7:{end_col}7")

        lbl_cell = ws[f"{start_col}6"]
        lbl_cell.value = label
        lbl_cell.font = Font(name="Arial", size=8, bold=True, color=FOREST_DARK)
        lbl_cell.alignment = Alignment(horizontal="center", vertical="bottom")

        val_cell = ws[f"{start_col}7"]
        val_cell.value = formula
        val_cell.font = Font(name="Arial", size=13, bold=True, color=FOREST_TEXT)
        val_cell.alignment = Alignment(horizontal="center", vertical="center")
        val_cell.number_format = num_fmt

        # Apply fill & crisp card borders to both merged cells
        for col_letter in (start_col, end_col):
            left_b = thin_forest if col_letter == start_col else None
            right_b = thin_forest if col_letter == end_col else None
            ws[f"{col_letter}6"].fill = mint_fill
            ws[f"{col_letter}6"].border = Border(
                top=thin_forest, left=left_b, right=right_b
            )
            ws[f"{col_letter}7"].fill = mint_fill
            ws[f"{col_letter}7"].border = Border(
                bottom=thin_forest, left=left_b, right=right_b
            )

    # Row 8: Section Label
    ws.merge_cells("A8:L8")
    sec_cell = ws["A8"]
    sec_cell.value = "CLIENT OUTREACH & DEAL LOG"
    sec_cell.font = Font(name="Arial", size=9, bold=True, color=FOREST_DARK)
    sec_cell.alignment = Alignment(horizontal="left", vertical="bottom")
    ws.row_dimensions[8].height = 22

    # Row 9: Deep Forest Green Table Header
    headers = [
        "Company Name",
        "Client Name & Email",
        "Demo App Sent",
        "Email Scheduled",
        "Days No Reply",
        "Status",
        "Plan / Scope",
        "Deal Value ($)",
        "Split & Retainer",
        "Payment Status",
        "Date Logged",
        "Follow-up / Notes",
    ]
    ws.row_dimensions[9].height = 30
    header_fill = PatternFill("solid", fgColor=FOREST_DARK)
    header_font = Font(name="Arial", size=9.5, bold=True, color=WHITE)

    for idx, text in enumerate(headers, start=1):
        cell = ws.cell(row=9, column=idx, value=text)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = Border(
            top=thin_forest, bottom=med_forest, left=thin_light, right=thin_light
        )

    # Data Rows
    today_iso = date.today().isoformat()
    row_border = Border(
        top=thin_light, bottom=thin_light, left=thin_light, right=thin_light
    )

    for row_offset, item in enumerate(clients):
        r = data_start_row + row_offset
        ws.row_dimensions[r].height = 28

        client_contact = item["client_name"]
        if item.get("client_email"):
            client_contact = f'{item["client_name"]} ({item["client_email"]})'

        days: Optional[int] = compute_days_fn(item["date_sent"], item["status"])

        split_parts = []
        if item.get("payment_split"):
            split_parts.append(item["payment_split"])
        if item.get("monthly_retainer_usd") is not None:
            split_parts.append(f'${item["monthly_retainer_usd"]:,.0f}/mo')
        split_summary = " · ".join(split_parts)

        values = [
            item["company_name"],
            client_contact,
            item["demo_app_sent"],
            item.get("scheduled_email_date") or None,
            days,
            item["status"],
            item.get("plan_scope") or "",
            item.get("deal_value_usd"),
            split_summary,
            item.get("payment_status") if (item.get("deal_value_usd") or item.get("plan_scope")) else "",
            item["date_sent"],
            item.get("notes") or "",
        ]

        row_bg = WHITE if row_offset % 2 == 0 else "FAFCFB"
        base_fill = PatternFill("solid", fgColor=row_bg)

        for col_idx, val in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col_idx, value=val)
            cell.font = Font(name="Arial", size=9.5, color="1E293B")
            cell.fill = base_fill
            cell.border = row_border
            cell.alignment = Alignment(
                horizontal="left", vertical="center", wrap_text=True
            )

        # Bold company name
        ws.cell(row=r, column=1).font = Font(name="Arial", size=9.5, bold=True, color=FOREST_TEXT)

        # Demo App pill styling
        app_bg, app_fg = APP_STYLES.get(item["demo_app_sent"], ("F1F5F9", "334155"))
        app_cell = ws.cell(row=r, column=3)
        app_cell.fill = PatternFill("solid", fgColor=app_bg)
        app_cell.font = Font(name="Arial", size=9, bold=True, color=app_fg)
        app_cell.alignment = Alignment(horizontal="center", vertical="center")

        # Email Scheduled styling
        sched = item.get("scheduled_email_date")
        sched_cell = ws.cell(row=r, column=4)
        sched_cell.alignment = Alignment(horizontal="center", vertical="center")
        if sched:
            if sched == today_iso:
                sched_cell.fill = PatternFill("solid", fgColor="DBEAFE")
                sched_cell.font = Font(name="Arial", size=9, bold=True, color="1D4ED8")
            elif sched < today_iso:
                sched_cell.fill = PatternFill("solid", fgColor="FEF3C7")
                sched_cell.font = Font(name="Arial", size=9, bold=True, color="B45309")
            else:
                sched_cell.fill = PatternFill("solid", fgColor="EDE9FE")
                sched_cell.font = Font(name="Arial", size=9, bold=True, color="6D28D9")

        # Days No Reply styling (3-6 amber, 7+ red)
        days_cell = ws.cell(row=r, column=5)
        days_cell.alignment = Alignment(horizontal="center", vertical="center")
        if days is not None:
            if days >= 7:
                days_cell.fill = PatternFill("solid", fgColor="FEE2E2")
                days_cell.font = Font(name="Arial", size=9.5, bold=True, color="B91C1C")
            elif days >= 3:
                days_cell.fill = PatternFill("solid", fgColor="FEF3C7")
                days_cell.font = Font(name="Arial", size=9.5, bold=True, color="B45309")
            else:
                days_cell.font = Font(name="Arial", size=9.5, color="475569")

        # Status pill styling
        st_bg, st_fg = STATUS_STYLES.get(item["status"], ("F1F5F9", "334155"))
        st_cell = ws.cell(row=r, column=6)
        st_cell.fill = PatternFill("solid", fgColor=st_bg)
        st_cell.font = Font(name="Arial", size=9, bold=True, color=st_fg)
        st_cell.alignment = Alignment(horizontal="center", vertical="center")

        # Deal Value currency format
        deal_cell = ws.cell(row=r, column=8)
        deal_cell.alignment = Alignment(horizontal="right", vertical="center")
        if item.get("deal_value_usd") is not None:
            deal_cell.number_format = "$#,##0"
            deal_cell.font = Font(name="Arial", size=9.5, bold=True, color=FOREST_TEXT)

        # Payment Status styling
        pay_cell = ws.cell(row=r, column=10)
        pay_cell.alignment = Alignment(horizontal="center", vertical="center")
        if pay_cell.value:
            p_bg, p_fg = PAYMENT_STYLES.get(str(pay_cell.value), ("F1F5F9", "475569"))
            pay_cell.fill = PatternFill("solid", fgColor=p_bg)
            pay_cell.font = Font(name="Arial", size=9, bold=True, color=p_fg)

        # Date Logged center
        ws.cell(row=r, column=11).alignment = Alignment(horizontal="center", vertical="center")

    # Summary / Totals Footer Row
    footer_row = data_end_row + 1
    ws.row_dimensions[footer_row].height = 24
    footer_border = Border(
        top=med_forest, bottom=med_forest, left=thin_light, right=thin_light
    )
    footer_fill = PatternFill("solid", fgColor=MINT_SOFT)
    footer_font = Font(name="Arial", size=9.5, bold=True, color=FOREST_TEXT)

    footer_values = {
        1: "Total / Summary",
        2: f'=COUNTA(A{data_start_row}:A{data_end_row})&" Companies"',
        4: f'=COUNTA(D{data_start_row}:D{data_end_row})&" Scheduled"',
        5: f'=COUNTIF(E{data_start_row}:E{data_end_row},">=3")&" Overdue"',
        6: f'=COUNTIF(F{data_start_row}:F{data_end_row},"Accepted")&" Accepted"',
        8: f"=SUM(H{data_start_row}:H{data_end_row})",
    }

    for col_idx in range(1, 13):
        cell = ws.cell(row=footer_row, column=col_idx, value=footer_values.get(col_idx, ""))
        cell.fill = footer_fill
        cell.font = footer_font
        cell.border = footer_border
        if col_idx == 8:
            cell.alignment = Alignment(horizontal="right", vertical="center")
            cell.number_format = "$#,##0"
        elif col_idx in (4, 5, 6):
            cell.alignment = Alignment(horizontal="center", vertical="center")
        else:
            cell.alignment = Alignment(horizontal="left", vertical="center")

    # Freeze panes below table header
    ws.freeze_panes = "A10"

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()
