# n8n integration

The dashboard calls n8n directly from the browser. Configure production webhook URLs in **Settings**. The browser sends JSON and expects a JSON response; enable CORS for the dashboard origin and handle preflight `OPTIONS` requests.

## Generate

Keep the existing JavaScript preparation, Basic LLM Chain, Gemini model, content processing, and validation nodes. Start this request/response path with an n8n **Webhook** node and finish with **Respond to Webhook**. The generation workflow returns a draft; it must not connect successful validation directly to LinkedIn's Create a Post node.

Request:

```json
{
  "topic": "User entered topic",
  "tone": "Professional",
  "targetAudience": "Optional audience",
  "instructions": "Optional requirements"
}
```

Return valid content with a shape such as:

```json
{ "success": true, "post": "Generated LinkedIn content" }
```

The dashboard also accepts `content`, `text`, `generatedPost`, or `output` instead of `post`. Return a non-2xx response or `{ "success": false, "message": "..." }` for generation or validation errors.

## Publish approval gate

Use a separate publish webhook. The dashboard calls it only after the user reviews a pending post, clicks **Approve & publish**, and confirms the dialog. The edited content and unique dashboard post ID are included:

```json
{
  "action": "publish",
  "postId": "unique-post-id",
  "topic": "Post topic",
  "content": "The exact edited content approved by the user",
  "approved": true,
  "approvedAt": "ISO-8601 timestamp"
}
```

Do not treat the browser-supplied `approved` boolean as authentication. Before LinkedIn publishing, the workflow must authenticate and authorize the caller, verify a server-side pending approval record for this post ID and user, verify the approved content matches, run final content validation, and atomically consume or mark the approval so a request cannot be replayed. Return `{ "success": true, "publishedAt": "...", "postUrl": "..." }` only after LinkedIn confirms publication. The dashboard records a post as published only after an explicit success response.

## Schedule, update, and cancel

Use a separate schedule webhook. It receives `action: "schedule"`, `"update"`, or `"cancel"`, along with the post ID. Schedule/update requests include the approved content, ISO-8601 `scheduledAt` converted from the user's local timezone, and `approved: true`. Return `{ "success": true, "scheduled": true, "scheduleId": "..." }` only after the scheduler confirms. For cancellation, return `{ "success": true, "cancelled": true }` only after the queued job is removed.

The scheduled execution must reload the approved record, ensure it is still authorized and not cancelled or superseded, revalidate the final content, and only then publish. If content or time is changed, update the server-side approval record and validate it again.

## Existing workflow shape

Preserve the existing Gemini generation and validation nodes for the generation webhook. Route valid content back to the dashboard for human review; route invalid content to a clear error response. Move LinkedIn's Create a Post operation behind the separate, approval-verifying publish workflow. The schedule workflow must use the same final approval and validation checks. A Schedule Trigger can run due approved jobs, but it must not generate-and-publish content without a stored approval.

## Security and data

Webhook URLs are stored in browser local storage and are not secret. Do not put Gemini, LinkedIn, or bearer credentials in the frontend. Protect n8n webhooks with authentication or a trusted server-side proxy, restrict CORS to known origins, and keep approval records in a server-side store. The dashboard's local history is per-browser and is not a substitute for that store.