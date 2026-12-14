from __future__ import annotations


def build_apps_script(base_url: str, sync_token: str) -> str:
    clean_url = base_url.rstrip("/")
    return f"""// =============================================================
// Outreach & Deal Tracker — Automatic Gmail Sync
// Account: aeonnirvana@gmail.com
// Reads: Inbox (replies), Sent, Scheduled (exact date & time), Drafts
// =============================================================

const TRACKER_URL = "{clean_url}";
const SYNC_TOKEN  = "{sync_token}";

function syncGmailToTracker() {{
  // 1. Fetch all logged clients with emails from your Railway app
  const targetsRes = UrlFetchApp.fetch(TRACKER_URL + "/api/gmail/targets", {{
    method: "get",
    headers: {{ "X-Sync-Token": SYNC_TOKEN }},
    muteHttpExceptions: true
  }});

  if (targetsRes.getResponseCode() !== 200) {{
    throw new Error("Could not fetch clients: " + targetsRes.getContentText());
  }}

  const targets = JSON.parse(targetsRes.getContentText());
  const tz = Session.getScriptTimeZone();

  // Pre-load drafts once for fast matching
  const draftEmails = new Set();
  try {{
    const drafts = GmailApp.getDrafts();
    for (let i = 0; i < drafts.length; i++) {{
      const toField = (drafts[i].getMessage().getTo() || "").toLowerCase();
      if (toField) draftEmails.add(toField);
    }}
  }} catch (e) {{
    Logger.log("Draft scan warning: " + e);
  }}

  const items = [];

  for (let i = 0; i < targets.length; i++) {{
    const client = targets[i];
    const email = (client.client_email || "").trim().toLowerCase();
    if (!email || email.indexOf("@") === -1) continue;

    let sentAt = null;
    let sentCount = 0;
    let repliedAt = null;
    let scheduledDate = null;
    let scheduledTime = null;
    let hasDraft = false;

    // A) Check Scheduled emails (exact date + time)
    try {{
      const schedThreads = GmailApp.search('to:"' + email + '" in:scheduled', 0, 5);
      if (schedThreads.length > 0) {{
        const msgs = schedThreads[0].getMessages();
        const latestSched = msgs[msgs.length - 1];
        const dt = latestSched.getDate();
        scheduledDate = Utilities.formatDate(dt, tz, "yyyy-MM-dd");
        scheduledTime = Utilities.formatDate(dt, tz, "HH:mm");
      }}
    }} catch (e) {{
      Logger.log("Scheduled check warning for " + email + ": " + e);
    }}

    // B) Check Inbox replies from this client
    try {{
      const replyThreads = GmailApp.search('from:"' + email + '" in:inbox', 0, 5);
      if (replyThreads.length > 0) {{
        const msgs = replyThreads[0].getMessages();
        for (let m = msgs.length - 1; m >= 0; m--) {{
          const fromAddr = (msgs[m].getFrom() || "").toLowerCase();
          if (fromAddr.indexOf(email) !== -1) {{
            repliedAt = msgs[m].getDate().toISOString();
            break;
          }}
        }}
      }}
    }} catch (e) {{
      Logger.log("Reply check warning for " + email + ": " + e);
    }}

    // C) Check Sent emails to this client
    try {{
      const sentThreads = GmailApp.search('to:"' + email + '" in:sent', 0, 10);
      for (let t = 0; t < sentThreads.length; t++) {{
        const msgs = sentThreads[t].getMessages();
        for (let m = 0; m < msgs.length; m++) {{
          const toAddr = (msgs[m].getTo() || "").toLowerCase();
          if (toAddr.indexOf(email) !== -1 && !msgs[m].isDraft()) {{
            sentCount++;
            const iso = msgs[m].getDate().toISOString();
            if (!sentAt || iso > sentAt) {{
              sentAt = iso;
            }}
          }}
        }}
      }}
    }} catch (e) {{
      Logger.log("Sent check warning for " + email + ": " + e);
    }}

    // D) Check Drafts
    draftEmails.forEach(function(toField) {{
      if (toField.indexOf(email) !== -1) {{
        hasDraft = true;
      }}
    }});

    // Determine highest-priority Gmail state
    let gmailState = "None";
    if (repliedAt) {{
      gmailState = "Replied";
    }} else if (sentCount >= 2) {{
      gmailState = "Followed Up";
    }} else if (sentCount === 1) {{
      gmailState = "Sent";
    }} else if (scheduledDate) {{
      gmailState = "Scheduled";
    }} else if (hasDraft) {{
      gmailState = "Drafted";
    }}

    items.push({{
      client_id: client.id,
      gmail_state: gmailState,
      sent_at: sentAt,
      replied_at: repliedAt,
      scheduled_date: scheduledDate,
      scheduled_time: scheduledTime
    }});
  }}

  // 2. Push results back to your Railway app
  const syncRes = UrlFetchApp.fetch(TRACKER_URL + "/api/gmail/sync", {{
    method: "post",
    contentType: "application/json",
    headers: {{ "X-Sync-Token": SYNC_TOKEN }},
    payload: JSON.stringify({{ items: items }}),
    muteHttpExceptions: true
  }});

  Logger.log("Sync response (" + syncRes.getResponseCode() + "): " + syncRes.getContentText());
}}
"""
