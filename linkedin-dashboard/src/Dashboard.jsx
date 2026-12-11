import { useEffect, useMemo, useState } from "react";
import "./Dashboard.css";
import {
  Activity, ArrowRight, Bell, CalendarDays, Check, CheckCircle2, CheckCheck, ChevronDown, CircleHelp,
  Clock3, Copy, ExternalLink, FileClock, FileText, Gauge, Inbox, LayoutDashboard, LoaderCircle, Menu,
  MessageSquareText, Pencil, Plus, RefreshCw, Send, Settings as SettingsIcon, ShieldCheck, Sparkles,
  Trash2, TriangleAlert, X, XCircle,
} from "lucide-react";

const POSTS_KEY = "linkflow.posts.v1";
const SETTINGS_KEY = "linkflow.settings.v1";
const tones = ["Professional", "Informative", "Engaging", "Inspirational", "Educational", "Technical", "Conversational"];
const navigation = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "create", label: "Create a post", icon: Plus },
  { id: "preview", label: "Post preview", icon: MessageSquareText },
  { id: "approvals", label: "Pending approvals", icon: Inbox },
  { id: "scheduled", label: "Scheduled posts", icon: CalendarDays },
  { id: "published", label: "Published posts", icon: Send },
  { id: "history", label: "Post history", icon: FileClock },
  { id: "workflow", label: "Workflow monitor", icon: Activity },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch { return fallback; }
}

function initialSettings() {
  return {
    generateWebhook: import.meta.env.VITE_N8N_GENERATE_WEBHOOK || "",
    publishWebhook: import.meta.env.VITE_N8N_PUBLISH_WEBHOOK || "",
    scheduleWebhook: import.meta.env.VITE_N8N_SCHEDULE_WEBHOOK || "",
    healthWebhook: import.meta.env.VITE_N8N_HEALTH_WEBHOOK || "",
    ...readStorage(SETTINGS_KEY, {}),
  };
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `post-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function extractPost(data) {
  if (typeof data === "string") return data.trim();
  if (Array.isArray(data)) return extractPost(data[0]);
  if (!data || typeof data !== "object") return "";
  const nested = data.data ?? data.result ?? data;
  if (typeof nested === "string") return nested.trim();
  return String(nested.post ?? nested.content ?? nested.text ?? nested.generatedPost ?? nested.output ?? "").trim();
}

async function callWebhook(url, payload, method = "POST") {
  if (!url.trim()) throw new Error("Add the required n8n webhook URL in Settings first.");
  let response;
  try {
    response = await fetch(url.trim(), {
      method,
      headers: method === "GET" ? undefined : { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify(payload),
    });
  } catch {
    throw new Error("Could not reach n8n. Check the webhook URL, workflow activation, and CORS settings.");
  }
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { post: text.trim() }; }
  const result = Array.isArray(data) ? data[0] : data;
  if (!response.ok || result?.success === false || result?.valid === false) {
    throw new Error(result?.message || result?.error || `n8n returned an error (${response.status}).`);
  }
  return result;
}

function validateContent(content, posts, currentId) {
  const errors = [];
  const normalized = content.trim();
  if (!normalized) errors.push("Post content cannot be empty.");
  if (normalized.length > 3000) errors.push("LinkedIn posts must be 3,000 characters or fewer.");
  if (normalized.length > 0 && normalized.length < 20) errors.push("Add a little more detail before approval.");
  if (normalized && posts.some((post) => post.id !== currentId && post.content.trim().toLowerCase() === normalized.toLowerCase())) {
    errors.push("This content matches another post in your history.");
  }
  return errors;
}

function formatDate(value, options = { dateStyle: "medium", timeStyle: "short" }) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : new Intl.DateTimeFormat(undefined, options).format(date);
}

function localScheduleInputs(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: "", time: "" };
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

function statusLabel(status) {
  return {
    pending_approval: "Pending approval", scheduled: "Scheduled", published: "Published", rejected: "Rejected",
    failed: "Failed", invalid: "Needs revision", publishing: "Publishing", cancelled: "Cancelled",
  }[status] || "Draft";
}

function StatusBadge({ status }) {
  return <span className={`status-badge status-${status}`}>{statusLabel(status)}</span>;
}

function EmptyState({ icon: Icon = FileText, title, detail, action, onAction }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={20} /></span><h3>{title}</h3><p>{detail}</p>{action && <button className="button button-secondary" onClick={onAction}><Plus size={16} />{action}</button>}</div>;
}

function App() {
  const [posts, setPosts] = useState(() => readStorage(POSTS_KEY, []));
  const [settings, setSettings] = useState(initialSettings);
  const [view, setView] = useState("dashboard");
  const [activePostId, setActivePostId] = useState(null);
  const [topic, setTopic] = useState("");
  const [tone, setTone] = useState(tones[0]);
  const [audience, setAudience] = useState("");
  const [instructions, setInstructions] = useState("");
  const [content, setContent] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState("");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [connection, setConnection] = useState("unknown");

  useEffect(() => {
    try { localStorage.setItem(POSTS_KEY, JSON.stringify(posts)); } catch { /* Storage may be unavailable. */ }
  }, [posts]);
  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* Storage may be unavailable. */ }
  }, [settings]);

  const activePost = posts.find((post) => post.id === activePostId) || null;
  const stats = useMemo(() => ({
    total: posts.length,
    published: posts.filter((post) => post.status === "published").length,
    pending: posts.filter((post) => post.status === "pending_approval").length,
    scheduled: posts.filter((post) => post.status === "scheduled").length,
    rejected: posts.filter((post) => post.status === "rejected").length,
    failed: posts.filter((post) => post.status === "failed").length,
  }), [posts]);
  const pendingPosts = posts.filter((post) => post.status === "pending_approval").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const scheduledPosts = posts.filter((post) => post.status === "scheduled").sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const publishedPosts = posts.filter((post) => post.status === "published").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const recentPosts = [...posts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
  const validationErrors = activePost ? validateContent(content, posts, activePost.id) : [];
  const hasWorkflowEndpoints = Boolean(settings.generateWebhook && settings.publishWebhook);
  const activeNav = navigation.find((item) => item.id === view);

  const flash = (type, message) => {
    setNotice({ type, message });
    window.clearTimeout(flash.timeout);
    flash.timeout = window.setTimeout(() => setNotice(null), 5200);
  };
  const updatePost = (id, changes) => {
    setPosts((current) => current.map((post) => post.id === id ? { ...post, ...changes, updatedAt: new Date().toISOString() } : post));
  };
  const openPost = (post, nextView = "preview") => {
    setActivePostId(post.id);
    setContent(post.content);
    setEditingSchedule(false);
    setView(nextView);
  };

  const generatePost = async (event) => {
    event.preventDefault();
    if (!topic.trim()) return flash("error", "Enter a topic before generating a post.");
    setLoading("generate");
    setNotice(null);
    try {
      const response = await callWebhook(settings.generateWebhook, {
        topic: topic.trim(), tone, targetAudience: audience.trim(), instructions: instructions.trim(),
      });
      const generated = extractPost(response);
      if (!generated) throw new Error("n8n responded without post content. Check the final workflow node's response mapping.");
      const id = makeId();
      const now = new Date().toISOString();
      const errors = validateContent(generated, posts, id);
      const post = {
        id, topic: topic.trim(), tone, targetAudience: audience.trim(), instructions: instructions.trim(),
        content: generated, status: errors.length ? "invalid" : "pending_approval", createdAt: now, updatedAt: now, validationErrors: errors,
      };
      setPosts((current) => [post, ...current]);
      setActivePostId(id);
      setContent(generated);
      setView("preview");
      if (errors.length) flash("error", `Post generated but needs revision: ${errors.join(" ")}`);
      else flash("success", "Post generated and sent to your approval queue. It has not been published.");
    } catch (error) {
      flash("error", error.message || "Post generation failed. Check your n8n workflow settings.");
    } finally { setLoading(""); }
  };

  const saveContent = () => {
    if (!activePost) return;
    const errors = validateContent(content, posts, activePost.id);
    updatePost(activePost.id, {
      content: content.trim(),
      status: errors.length ? "invalid" : activePost.status === "invalid" ? "pending_approval" : activePost.status,
      validationErrors: errors,
    });
    flash(errors.length ? "error" : "success", errors.length ? errors.join(" ") : "Your edits have been saved.");
  };
  const rejectPost = () => {
    if (!activePost) return;
    updatePost(activePost.id, { content: content.trim(), status: "rejected" });
    flash("success", "Post rejected. It will not be published.");
    setView("approvals");
  };
  const regeneratePost = () => {
    if (!activePost) return;
    setTopic(activePost.topic);
    setTone(activePost.tone || tones[0]);
    setAudience(activePost.targetAudience || "");
    setInstructions(activePost.instructions || "");
    setView("create");
  };

  const publishPost = async () => {
    if (!activePost || validationErrors.length) return flash("error", validationErrors[0] || "Choose a post to publish.");
    setConfirmPublish(false);
    setLoading("publish");
    updatePost(activePost.id, { content: content.trim(), status: "publishing", approvedAt: new Date().toISOString() });
    try {
      const result = await callWebhook(settings.publishWebhook, {
        action: "publish", postId: activePost.id, topic: activePost.topic, content: content.trim(),
        approved: true, approvedAt: new Date().toISOString(),
      });
      if (!(result?.success === true || result?.published === true || result?.status === "published")) {
        throw new Error(result?.message || "n8n did not confirm publication. No published result was recorded.");
      }
      const postUrl = result.postUrl || result.linkedinUrl || result.url || result.data?.postUrl || "";
      updatePost(activePost.id, { content: content.trim(), status: "published", publishedAt: result.publishedAt || new Date().toISOString(), postUrl, workflowResult: result });
      flash("success", "LinkedIn confirmed this post was published.");
      setView("published");
    } catch (error) {
      updatePost(activePost.id, { content: content.trim(), status: "failed", error: error.message });
      flash("error", error.message || "Publishing failed. Review the workflow result before retrying.");
    } finally { setLoading(""); }
  };

  const approveSchedule = async () => {
    if (!activePost) return;
    const when = new Date(`${scheduleDate}T${scheduleTime}`);
    if (!scheduleDate || !scheduleTime || Number.isNaN(when.getTime()) || when <= new Date()) return flash("error", "Choose a future date and time in your local timezone.");
    const errors = validateContent(content, posts, activePost.id);
    if (errors.length) return flash("error", errors.join(" "));
    setLoading("schedule");
    try {
      const result = await callWebhook(settings.scheduleWebhook, {
        action: "schedule", postId: activePost.id, topic: activePost.topic, content: content.trim(),
        scheduledAt: when.toISOString(), approved: true, approvedAt: new Date().toISOString(),
      });
      if (!(result?.success === true || result?.scheduled === true || result?.status === "scheduled")) {
        throw new Error(result?.message || "n8n did not confirm the scheduled post.");
      }
      updatePost(activePost.id, { content: content.trim(), status: "scheduled", scheduledAt: when.toISOString(), scheduleId: result.scheduleId || result.id || "", workflowResult: result });
      setScheduleDate("");
      setScheduleTime("");
      flash("success", "Post approved and scheduled with n8n.");
      setView("scheduled");
    } catch (error) { flash("error", error.message || "Scheduling failed."); }
    finally { setLoading(""); }
  };
  const cancelScheduledPost = async (post) => {
    setLoading(`cancel-${post.id}`);
    try {
      const result = await callWebhook(settings.scheduleWebhook, { action: "cancel", postId: post.id, scheduleId: post.scheduleId });
      if (!(result?.success === true || result?.cancelled === true || result?.status === "cancelled")) {
        throw new Error(result?.message || "n8n did not confirm schedule cancellation.");
      }
      updatePost(post.id, { status: "cancelled" });
      flash("success", "Scheduled post cancelled.");
    } catch (error) { flash("error", error.message || "Could not cancel this scheduled post."); }
    finally { setLoading(""); }
  };
  const startScheduleEdit = () => {
    if (!activePost) return;
    setContent(activePost.content);
    const localDateTime = localScheduleInputs(activePost.scheduledAt);
    setScheduleDate(localDateTime.date);
    setScheduleTime(localDateTime.time);
    setEditingSchedule(true);
  };
  const saveScheduledEdits = async () => {
    if (!activePost) return;
    const when = new Date(`${scheduleDate}T${scheduleTime}`);
    if (!scheduleDate || !scheduleTime || Number.isNaN(when.getTime()) || when <= new Date()) {
      flash("error", "Choose a future date and time in your local timezone.");
      return;
    }
    const errors = validateContent(content, posts, activePost.id);
    if (errors.length) return flash("error", errors.join(" "));
    setLoading("schedule-update");
    try {
      const result = await callWebhook(settings.scheduleWebhook, {
        action: "update", postId: activePost.id, scheduleId: activePost.scheduleId,
        topic: activePost.topic, content: content.trim(), scheduledAt: when.toISOString(),
        approved: true, approvedAt: new Date().toISOString(),
      });
      if (!(result?.success === true || result?.scheduled === true || result?.status === "scheduled")) {
        throw new Error(result?.message || "n8n did not confirm the schedule update.");
      }
      updatePost(activePost.id, { content: content.trim(), scheduledAt: when.toISOString(), scheduleId: result.scheduleId || activePost.scheduleId, workflowResult: result });
      setEditingSchedule(false);
      flash("success", "Scheduled post updated and confirmed by n8n.");
    } catch (error) { flash("error", error.message || "Could not update this scheduled post."); }
    finally { setLoading(""); }
  };
  const checkConnection = async () => {
    setLoading("connection");
    if (!settings.healthWebhook) {
      setConnection("unavailable");
      flash("error", "Add an n8n health-check webhook in Settings to verify the connection.");
      setLoading("");
      return;
    }
    try {
      const result = await callWebhook(settings.healthWebhook, { action: "health", source: "linkflow-dashboard" });
      if (result?.success === false || result?.status === "unavailable") throw new Error("n8n health check was not successful.");
      setConnection("connected");
      flash("success", "n8n health check responded successfully.");
    } catch (error) {
      setConnection("unavailable");
      flash("error", error.message || "n8n could not be reached.");
    } finally { setLoading(""); }
  };
  const copyContent = async () => {
    try { await navigator.clipboard.writeText(content); flash("success", "Post copied to clipboard."); }
    catch { flash("error", "Clipboard access is unavailable in this browser."); }
  };
  const changeView = (nextView) => { setView(nextView); setMobileNavOpen(false); setNotice(null); };
  const filteredHistory = posts.filter((post) => {
    if (historyFilter === "all") return true;
    if (historyFilter === "drafts") return post.status === "pending_approval" || post.status === "invalid";
    return post.status === historyFilter;
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const renderPreview = (showActions = true) => activePost ? <div className="preview-layout">
    <section className="panel preview-panel"><div className="panel-heading"><div><p className="eyebrow">POST PREVIEW</p><h2>Review your content</h2></div><StatusBadge status={activePost.status} /></div>
      <div className="linkedin-card"><div className="profile-row"><div className="profile-avatar">LF</div><div><strong>Your LinkedIn profile</strong><span>Post preview · visible to your audience</span></div><span className="linkedin-mark">in</span></div>
        {activePost.status === "pending_approval" || activePost.status === "invalid" || (activePost.status === "scheduled" && editingSchedule) ? <textarea className="content-editor" value={content} onChange={(event) => setContent(event.target.value)} aria-label="Edit LinkedIn post content" /> : <p className="post-copy">{activePost.content}</p>}
        <div className="preview-meta"><span>{content.length} / 3,000 characters</span><span>{formatDate(activePost.createdAt)}</span></div><div className="preview-actions"><span>Like</span><span>Comment</span><span>Repost</span><span>Send</span></div>
      </div>
      {validationErrors.length > 0 && <div className="validation-box validation-error"><TriangleAlert size={16} /><div><strong>Needs attention</strong>{validationErrors.map((error) => <span key={error}>{error}</span>)}</div></div>}
      {content.trim().length > 0 && content.trim().length <= 3000 && content.trim().length >= 20 && !validationErrors.length && <div className="validation-box validation-ok"><CheckCircle2 size={16} /><span>Content checks passed. Publishing still requires your approval.</span></div>}
      {showActions && <div className="post-actions"><button className="button button-secondary" onClick={copyContent}><Copy size={16} />Copy content</button>
        {(activePost.status === "pending_approval" || activePost.status === "invalid") && <><button className="button button-secondary" onClick={saveContent}><Check size={16} />Save edits</button><button className="button button-quiet" onClick={regeneratePost}><RefreshCw size={16} />Regenerate</button><button className="button button-danger-quiet" onClick={rejectPost}><XCircle size={16} />Reject</button><button className="button button-primary" disabled={validationErrors.length > 0} onClick={() => setConfirmPublish(true)}><ShieldCheck size={16} />Approve &amp; publish</button></>}
        {activePost.status === "scheduled" && !editingSchedule && <><button className="button button-secondary" onClick={startScheduleEdit}><Pencil size={16} />Edit post / time</button><button className="button button-danger-quiet" onClick={() => cancelScheduledPost(activePost)}><XCircle size={16} />Cancel schedule</button></>}
        {activePost.status === "scheduled" && editingSchedule && <><button className="button button-secondary" onClick={() => { setEditingSchedule(false); setContent(activePost.content); }}><X size={16} />Discard edits</button><button className="button button-primary" onClick={saveScheduledEdits} disabled={validationErrors.length > 0 || loading === "schedule-update"}>{loading === "schedule-update" ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}Approve schedule update</button></>}
      </div>}
    </section>
    {(activePost.status === "pending_approval" || (activePost.status === "scheduled" && editingSchedule)) && <section className="panel schedule-panel"><div className="panel-heading"><div><p className="eyebrow">{editingSchedule ? "APPROVED UPDATE" : "ALTERNATIVE"}</p><h2>{editingSchedule ? "Update schedule" : "Schedule this post"}</h2></div><CalendarDays size={19} /></div><p className="muted">{editingSchedule ? "Approving this change sends the edited content and new time to n8n for validation." : "Scheduling also requires approval. n8n must perform a final validation before publishing."}</p><div className="schedule-fields"><label>Date<input type="date" value={scheduleDate} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setScheduleDate(event.target.value)} /></label><label>Time<input type="time" value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} /></label></div><button className="button button-secondary full-width" onClick={editingSchedule ? saveScheduledEdits : approveSchedule} disabled={loading === "schedule" || loading === "schedule-update"}>{loading === "schedule" || loading === "schedule-update" ? <LoaderCircle className="spin" size={16} /> : <CalendarDays size={16} />}{editingSchedule ? "Approve schedule update" : "Approve & schedule"}</button></section>}
  </div> : <EmptyState icon={MessageSquareText} title="No post selected" detail="Generate a post or select one from your approval queue to review it here." action="Create a post" onAction={() => changeView("create")} />;

  const renderHistoryRows = (items) => items.length ? <div className="table-wrap"><table><thead><tr><th>Post ID</th><th>Topic / Content</th><th>Created</th><th>Published / Scheduled</th><th>Status</th><th /></tr></thead><tbody>{items.map((post) => <tr key={post.id}><td><code className="post-id">{post.id}</code></td><td><button className="table-link" onClick={() => openPost(post)}>{post.topic || "Untitled post"}</button><span className="table-subtext">{post.content.slice(0, 90)}{post.content.length > 90 ? "…" : ""}</span></td><td>{formatDate(post.createdAt)}</td><td>{formatDate(post.publishedAt || post.scheduledAt)}</td><td><StatusBadge status={post.status} /></td><td>{post.postUrl ? <a className="icon-link" href={post.postUrl} target="_blank" rel="noreferrer" aria-label="Open LinkedIn post"><ExternalLink size={16} /></a> : <button className="icon-button" onClick={() => openPost(post)} aria-label="Open post"><ArrowRight size={16} /></button>}</td></tr>)}</tbody></table></div> : <EmptyState icon={Inbox} title="Nothing here yet" detail="Posts will appear here after they are generated and saved." action="Create a post" onAction={() => changeView("create")} />;

  const renderScheduled = () => scheduledPosts.length ? <div className="stack-list">{scheduledPosts.map((post) => <article className="post-row" key={post.id}><div className="post-row-icon"><CalendarDays size={18} /></div><div className="post-row-body"><div className="row-title"><h3>{post.topic}</h3><StatusBadge status="scheduled" /></div><p>{post.content.slice(0, 180)}{post.content.length > 180 ? "…" : ""}</p><span className="row-date"><Clock3 size={14} />{formatDate(post.scheduledAt)}</span></div><div className="row-buttons"><button className="button button-secondary button-small" onClick={() => openPost(post)}><Pencil size={15} />Review</button><button className="button button-danger-quiet button-small" disabled={loading === `cancel-${post.id}`} onClick={() => cancelScheduledPost(post)}>{loading === `cancel-${post.id}` ? <LoaderCircle className="spin" size={15} /> : <Trash2 size={15} />}Cancel</button></div></article>)}</div> : <EmptyState icon={CalendarDays} title="No scheduled posts" detail="Approve a post for scheduling from its preview. Scheduled posts are stored only after n8n confirms the request." action="Review approvals" onAction={() => changeView("approvals")} />;

  const renderDashboard = () => <><div className="welcome-row"><div><p className="eyebrow">YOUR WORKSPACE</p><h1>Good work starts with a good post.</h1><p className="page-subtitle">Create, review, and manage your LinkedIn content in one place.</p></div><button className="button button-primary" onClick={() => changeView("create")}><Plus size={17} />Create a post</button></div>
    <div className="integration-strip"><div className={`integration-dot ${connection === "connected" ? "dot-connected" : connection === "unavailable" ? "dot-error" : ""}`} /><div><strong>{connection === "connected" ? "n8n responding" : connection === "unavailable" ? "n8n unavailable" : hasWorkflowEndpoints ? "n8n endpoints configured" : "n8n not configured"}</strong><span>{connection === "connected" ? "Last health check responded successfully" : hasWorkflowEndpoints ? "Connection has not been verified yet" : "Add your workflow URLs in Settings to start"}</span></div><button className="text-button" onClick={() => changeView("workflow")}>Workflow status <ArrowRight size={15} /></button></div>
    <div className="stats-grid">{[{ label: "Posts generated", value: stats.total, icon: FileText, color: "blue" }, { label: "Successfully published", value: stats.published, icon: CheckCircle2, color: "green" }, { label: "Pending approval", value: stats.pending, icon: ShieldCheck, color: "amber" }, { label: "Scheduled", value: stats.scheduled, icon: CalendarDays, color: "violet" }, { label: "Rejected", value: stats.rejected, icon: XCircle, color: "gray" }, { label: "Failed", value: stats.failed, icon: TriangleAlert, color: "red" }].map(({ label, value, icon: Icon, color }) => <article className="stat-card" key={label}><div className={`stat-icon icon-${color}`}><Icon size={17} /></div><span className="stat-value">{value}</span><span className="stat-label">{label}</span></article>)}</div>
    <section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">WORKSPACE ACTIVITY</p><h2>Recent activity</h2></div><button className="text-button" onClick={() => changeView("history")}>View history <ArrowRight size={15} /></button></div>{recentPosts.length ? <div className="activity-list">{recentPosts.map((post) => <button className="activity-item" key={post.id} onClick={() => openPost(post)}><span className={`activity-icon activity-${post.status}`}><Activity size={16} /></span><span className="activity-copy"><strong>{post.topic}</strong><span>{statusLabel(post.status)} · {formatDate(post.updatedAt)}</span></span><StatusBadge status={post.status} /><ArrowRight className="activity-arrow" size={15} /></button>)}</div> : <EmptyState icon={Activity} title="Your activity will show up here" detail="Generate your first post to start building an activity history." action="Create your first post" onAction={() => changeView("create")} />}</section>
  </>;

  const renderCreate = () => <><div className="page-heading"><p className="eyebrow">AI CONTENT STUDIO</p><h1>Create a LinkedIn post</h1><p className="page-subtitle">Gemini drafts. You review. Nothing publishes without your approval.</p></div><div className="create-layout"><form className="panel create-form" onSubmit={generatePost}><div className="panel-heading"><div><p className="eyebrow">NEW DRAFT</p><h2>Set up your post</h2></div><Sparkles size={19} /></div>
    <label className="field-label" htmlFor="topic">Topic <span>Required</span></label><input id="topic" className="form-control" value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. What good product feedback looks like" maxLength={180} required />
    <label className="field-label" htmlFor="tone">Writing tone</label><div className="select-wrap"><select id="tone" className="form-control" value={tone} onChange={(event) => setTone(event.target.value)}>{tones.map((option) => <option key={option}>{option}</option>)}</select><ChevronDown size={16} /></div>
    <label className="field-label" htmlFor="audience">Target audience <span>Optional</span></label><input id="audience" className="form-control" value={audience} onChange={(event) => setAudience(event.target.value)} placeholder="e.g. Early-career product managers" maxLength={180} />
    <label className="field-label" htmlFor="instructions">Additional instructions <span>Optional</span></label><textarea id="instructions" className="form-control instructions-input" value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Key points, examples, or details to include…" maxLength={1200} />
    {!settings.generateWebhook && <div className="inline-alert"><TriangleAlert size={16} /><span>Generation is not connected yet. Add the n8n generation webhook in <button type="button" className="inline-link" onClick={() => changeView("settings")}>Settings</button>.</span></div>}
    <button className="button button-primary generate-button" type="submit" disabled={Boolean(loading)}>{loading === "generate" ? <LoaderCircle className="spin" size={17} /> : <Sparkles size={17} />}{loading === "generate" ? "Generating with Gemini…" : "Generate LinkedIn post"}<ArrowRight size={16} /></button><p className="form-footnote"><ShieldCheck size={14} />Generated content stays a draft until you approve it.</p>
  </form><aside className="create-aside"><section className="aside-note"><span className="aside-note-icon"><Gauge size={18} /></span><h3>Built for a human review</h3><p>Every draft is checked before it can enter the publish flow. Your edited version is the one sent to n8n.</p><div className="workflow-steps"><span><b>1</b> Generate</span><ArrowRight size={14} /><span><b>2</b> Review</span><ArrowRight size={14} /><span><b>3</b> Approve</span></div></section><div className="aside-info"><CircleHelp size={17} /><p>Connect an active n8n webhook in Settings. CORS must allow this dashboard's origin.</p></div></aside></div></>;

  const renderApprovals = () => <><div className="page-heading"><p className="eyebrow">HUMAN REVIEW</p><h1>Pending approvals <span className="heading-count">{pendingPosts.length}</span></h1><p className="page-subtitle">Review every generated post before it can be published or scheduled.</p></div>{pendingPosts.length ? <div className="approval-list">{pendingPosts.map((post) => <article className="approval-card" key={post.id}><div className="approval-card-top"><div><p className="eyebrow">{post.tone} · {formatDate(post.createdAt)}</p><h2>{post.topic}</h2></div><StatusBadge status={post.status} /></div><p className="approval-excerpt">{post.content}</p><div className="approval-footer"><span>{post.content.length} characters</span><button className="button button-primary button-small" onClick={() => openPost(post)}><ShieldCheck size={15} />Review &amp; decide</button></div></article>)}</div> : <EmptyState icon={CheckCheck} title="All caught up" detail="Newly generated posts will wait here for your review." action="Create a post" onAction={() => changeView("create")} />}</>;

  const renderSettings = () => <><div className="page-heading"><p className="eyebrow">WORKSPACE CONFIGURATION</p><h1>Settings</h1><p className="page-subtitle">Connect this dashboard to your n8n workflows. URLs are saved in this browser.</p></div><section className="panel settings-panel"><div className="panel-heading"><div><p className="eyebrow">N8N WEBHOOKS</p><h2>Workflow endpoints</h2></div><SettingsIcon size={19} /></div><p className="muted settings-intro">Use production webhook URLs from active n8n workflows. The browser sends requests directly; configure CORS and authentication in your deployment.</p>
    {[["generateWebhook", "Generate post", "POST · Receives topic, tone, targetAudience, instructions"], ["publishWebhook", "Publish approved post", "POST · Must verify approved=true and postId before publishing"], ["scheduleWebhook", "Schedule / cancel post", "POST · Must validate again before scheduled publishing"], ["healthWebhook", "Connection health check", "POST · Optional endpoint returning a successful response"]].map(([key, label, detail]) => <label className="endpoint-field" key={key}><span className="endpoint-label">{label}<small>{detail}</small></span><input className="form-control endpoint-input" type="url" value={settings[key]} onChange={(event) => { setSettings((current) => ({ ...current, [key]: event.target.value })); setConnection("unknown"); }} placeholder="https://your-n8n-host/webhook/…" /></label>)}
    <div className="settings-footer"><span><CheckCircle2 size={15} />Changes save automatically in this browser</span><button className="button button-secondary" onClick={checkConnection} disabled={Boolean(loading)}>{loading === "connection" ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}Test connection</button></div><div className="security-note"><ShieldCheck size={17} /><p><strong>Approval is enforced at the request boundary.</strong> The publish webhook receives an explicit approval flag and unique post ID. Configure n8n to reject requests without approval and to validate content again before LinkedIn publishing.</p></div>
  </section><section className="panel data-panel"><div className="panel-heading"><div><p className="eyebrow">LOCAL DATA</p><h2>Your saved posts</h2></div></div><p className="muted">Posts and webhook URLs are stored in this browser's local storage. Clearing browser data removes them.</p><span className="local-count">{posts.length} saved {posts.length === 1 ? "post" : "posts"}</span></section></>;

  const renderWorkflow = () => <><div className="page-heading"><p className="eyebrow">AUTOMATION</p><h1>Workflow monitor</h1><p className="page-subtitle">A clear view of configured endpoints and recent workflow outcomes.</p></div><section className="panel workflow-panel"><div className="panel-heading"><div><p className="eyebrow">N8N CONNECTION</p><h2>{connection === "connected" ? "Connection verified" : connection === "unavailable" ? "Connection unavailable" : hasWorkflowEndpoints ? "Endpoints configured" : "No workflow connected"}</h2></div><span className={`workflow-indicator ${connection === "connected" ? "is-connected" : connection === "unavailable" ? "is-unavailable" : ""}`}><span />{connection === "connected" ? "Connected" : connection === "unavailable" ? "Unavailable" : "Not verified"}</span></div><p className="muted">This status reflects an actual health-check response, not just a saved URL.</p><div className="endpoint-status-list">{[["Generate", settings.generateWebhook], ["Publish", settings.publishWebhook], ["Schedule", settings.scheduleWebhook], ["Health check", settings.healthWebhook]].map(([label, url]) => <div className="endpoint-status" key={label}><span>{label}</span><code>{url || "Not configured"}</code><span className={url ? "configured-mark" : "missing-mark"}>{url ? "Configured" : "Missing"}</span></div>)}</div><div className="workflow-actions"><button className="button button-primary" onClick={checkConnection} disabled={Boolean(loading)}>{loading === "connection" ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}Check connection</button><button className="button button-secondary" onClick={() => changeView("settings")}><SettingsIcon size={16} />Configure endpoints</button></div></section><section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">RECENT RESULTS</p><h2>Workflow activity</h2></div></div>{recentPosts.length ? renderHistoryRows(recentPosts) : <EmptyState icon={Activity} title="No workflow runs yet" detail="Run a generation workflow to see its real results here." />}</section></>;

  const renderHistory = () => <><div className="page-heading"><p className="eyebrow">YOUR CONTENT</p><h1>Post history</h1><p className="page-subtitle">Generated content and confirmed publishing results saved in this browser.</p></div><div className="filter-bar"><div className="filter-tabs">{[["all", "All posts"], ["drafts", "Drafts"], ["scheduled", "Scheduled"], ["published", "Published"], ["rejected", "Rejected"], ["failed", "Failed"]].map(([key, label]) => <button key={key} className={historyFilter === key ? "filter-tab selected" : "filter-tab"} onClick={() => setHistoryFilter(key)}>{label}</button>)}</div><span>{filteredHistory.length} {filteredHistory.length === 1 ? "post" : "posts"}</span></div>{renderHistoryRows(filteredHistory)}</>;

  const renderView = () => {
    if (view === "dashboard") return renderDashboard();
    if (view === "create") return renderCreate();
    if (view === "preview") return <><div className="page-heading"><p className="eyebrow">REVIEW &amp; APPROVAL</p><h1>Post preview</h1><p className="page-subtitle">Check your content and make any edits before approving it.</p></div>{renderPreview()}</>;
    if (view === "approvals") return renderApprovals();
    if (view === "scheduled") return <><div className="page-heading"><p className="eyebrow">UP NEXT</p><h1>Scheduled posts <span className="heading-count">{scheduledPosts.length}</span></h1><p className="page-subtitle">Times are shown in your local timezone. Scheduling requires n8n confirmation.</p></div>{renderScheduled()}</>;
    if (view === "published") return <><div className="page-heading"><p className="eyebrow">LIVE ON LINKEDIN</p><h1>Published posts</h1><p className="page-subtitle">Only posts confirmed by the publishing workflow appear here.</p></div>{renderHistoryRows(publishedPosts)}</>;
    if (view === "history") return renderHistory();
    if (view === "workflow") return renderWorkflow();
    return renderSettings();
  };

  return <div className="app-shell"><aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
    <div className="brand"><div className="brand-symbol"><span>in</span><Sparkles size={12} /></div><div className="brand-name">LinkFlow<span> AI</span><small>CONTENT WORKSPACE</small></div></div><div className="workspace-label">WORKSPACE</div><nav className="side-nav" aria-label="Main navigation">{navigation.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${view === id ? "nav-active" : ""}`} onClick={() => changeView(id)}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{id === "approvals" && stats.pending > 0 && <span className="nav-count">{stats.pending}</span>}</button>)}</nav>
    <div className="sidebar-bottom"><div className="sidebar-tip"><Sparkles size={16} /><span>Every post, reviewed by you.</span></div><button className="sidebar-help" onClick={() => changeView("settings")}><CircleHelp size={16} />Integration setup</button></div>
  </aside>{mobileNavOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
  <div className="app-main"><header className="topbar"><button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={20} /></button><div className="breadcrumb"><span>LinkFlow AI</span><span>/</span><strong>{activeNav?.label || "Dashboard"}</strong></div><div className="topbar-right"><span className={`topbar-status ${connection === "connected" ? "topbar-connected" : connection === "unavailable" ? "topbar-error" : ""}`}><span />{connection === "connected" ? "n8n connected" : connection === "unavailable" ? "n8n unavailable" : hasWorkflowEndpoints ? "n8n unverified" : "n8n not configured"}</span><button className="icon-button notification-button" aria-label="Pending approvals" onClick={() => changeView("approvals")}><Bell size={18} />{stats.pending > 0 && <span className="notification-dot" />}</button><div className="account-avatar">LF</div></div></header>
    <main className="page-content">{notice && <div className={`notice notice-${notice.type}`} role="status"><span>{notice.type === "success" ? <CheckCircle2 size={17} /> : <TriangleAlert size={17} />}{notice.message}</span><button className="icon-button" onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={16} /></button></div>}{renderView()}</main></div>
  {confirmPublish && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmPublish(false); }}><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><button className="modal-close icon-button" onClick={() => setConfirmPublish(false)} aria-label="Close"><X size={18} /></button><span className="confirm-icon"><ShieldCheck size={23} /></span><p className="eyebrow">FINAL APPROVAL</p><h2 id="confirm-title">Are you sure you want to publish this post on LinkedIn?</h2><p className="muted">Your edited content will be sent to n8n with your approval and a unique post ID.</p><div className="confirm-actions"><button className="button button-secondary" onClick={() => setConfirmPublish(false)}>Cancel</button><button className="button button-primary" onClick={publishPost} disabled={Boolean(loading)}>{loading === "publish" ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />}Confirm &amp; publish</button></div></section></div>}
  </div>;
}

export default App;