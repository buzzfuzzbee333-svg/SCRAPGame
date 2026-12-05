import { FormEvent, useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

type Platform = {
  id: string;
  name: string;
  website_url: string;
  schedule_timezone: string | null;
  schedule_confidence: "unverified" | "estimated" | "verified";
};

type UserPlatform = {
  id: string;
  platform_id: string | null;
  custom_name: string | null;
  custom_website_url: string | null;
  platform_catalog: Platform | null;
};

type Submission = {
  id: string;
  name: string;
  website_url: string;
  details: string | null;
  created_at: string;
};

type Claim = { user_platform_id: string; claimed_at: string };

function AuthScreen() {
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin }
        });
        if (error) throw error;
        setMessage("Account created. Check your email if confirmation is enabled, then sign in.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="eyebrow">BONUS ORGANIZER</p>
        <h1>Sweep<span>Riot</span></h1>
        <p className="muted">Keep your platforms, reset information, and claim history in one place.</p>
        <div className="tabs">
          <button className={mode === "signup" ? "tab active" : "tab"} onClick={() => setMode("signup")}>Create account</button>
          <button className={mode === "signin" ? "tab active" : "tab"} onClick={() => setMode("signin")}>Sign in</button>
        </div>
        <form onSubmit={submit} className="stack">
          <label>Email<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label>Password<input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={6} required value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button className="primary" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}</button>
        </form>
        {message && <p className="notice" role="status">{message}</p>}
        <p className="fine-print">SweepRiot does not log in to sweepstakes platforms or claim bonuses for you. Claims are completed manually on the official platform.</p>
      </section>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [mine, setMine] = useState<UserPlatform[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [platformId, setPlatformId] = useState("");
  const [customName, setCustomName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [submissionName, setSubmissionName] = useState("");
  const [submissionUrl, setSubmissionUrl] = useState("");
  const [submissionDetails, setSubmissionDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setCheckingSession(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!session?.user) return;
    const userId = session.user.id;
    const [catalog, lineup, claimRows, profile] = await Promise.all([
      supabase.from("platform_catalog").select("id,name,website_url,schedule_timezone,schedule_confidence").eq("status", "approved").order("name"),
      supabase.from("user_platforms").select("id,platform_id,custom_name,custom_website_url,platform_catalog(id,name,website_url,schedule_timezone,schedule_confidence)").eq("user_id", userId).order("created_at"),
      supabase.from("claim_records").select("user_platform_id,claimed_at").eq("user_id", userId).order("claimed_at", { ascending: false }).limit(100),
      supabase.from("profiles").select("role").eq("id", userId).maybeSingle()
    ]);
    const error = catalog.error || lineup.error || claimRows.error || profile.error;
    if (error) throw error;
    setPlatforms((catalog.data || []) as Platform[]);
    setMine((lineup.data || []) as unknown as UserPlatform[]);
    setClaims((claimRows.data || []) as Claim[]);
    const admin = profile.data?.role === "admin";
    setIsAdmin(admin);
    if (admin) {
      const pending = await supabase.from("platform_submissions").select("id,name,website_url,details,created_at").eq("review_status", "pending").order("created_at");
      if (pending.error) throw pending.error;
      setSubmissions((pending.data || []) as Submission[]);
    } else {
      setSubmissions([]);
    }
  }, [session]);

  useEffect(() => {
    if (session) loadDashboard().catch(error => setMessage(error.message || "Could not load dashboard."));
  }, [session, loadDashboard]);

  async function addDirectoryPlatform(event: FormEvent) {
    event.preventDefault();
    if (!session || !platformId) return;
    setBusy(true); setMessage("");
    const { error } = await supabase.from("user_platforms").insert({ user_id: session.user.id, platform_id: platformId });
    if (error) setMessage(error.message);
    else { setPlatformId(""); setMessage("Platform added to your lineup."); await loadDashboard(); }
    setBusy(false);
  }

  async function addCustomPlatform(event: FormEvent) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setMessage("");
    const { error } = await supabase.from("user_platforms").insert({
      user_id: session.user.id,
      custom_name: customName.trim(),
      custom_website_url: customUrl.trim()
    });
    if (error) setMessage(error.message);
    else { setCustomName(""); setCustomUrl(""); setMessage("Custom platform added."); await loadDashboard(); }
    setBusy(false);
  }

  async function recordClaim(id: string) {
    if (!session) return;
    setBusy(true); setMessage("");
    const { error } = await supabase.from("claim_records").insert({ user_id: session.user.id, user_platform_id: id });
    if (error) setMessage(error.message);
    else { setMessage("Claim recorded."); await loadDashboard(); }
    setBusy(false);
  }

  async function submitPlatform(event: FormEvent) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setMessage("");
    const { error } = await supabase.from("platform_submissions").insert({
      submitted_by: session.user.id,
      name: submissionName.trim(),
      website_url: submissionUrl.trim(),
      details: submissionDetails.trim() || null
    });
    if (error) setMessage(error.message);
    else { setSubmissionName(""); setSubmissionUrl(""); setSubmissionDetails(""); setMessage("Submission sent for admin review."); }
    setBusy(false);
  }

  async function reviewSubmission(id: string, decision: "approve" | "reject") {
    setBusy(true); setMessage("");
    const { error } = await supabase.rpc("review_platform_submission", { p_submission_id: id, p_decision: decision });
    if (error) setMessage(error.message);
    else { setMessage("Submission reviewed."); await loadDashboard(); }
    setBusy(false);
  }

  if (!isSupabaseConfigured) {
    return <main className="auth-shell"><section className="auth-card"><p className="eyebrow">SETUP REQUIRED</p><h1>Sweep<span>Riot</span></h1><p>Add the Supabase project URL and publishable/anon key to your local <code>.env</code> file. See <code>docs/SETUP.md</code>.</p></section></main>;
  }
  if (checkingSession) return <main className="auth-shell"><p className="muted">Loading…</p></main>;
  if (!session) return <AuthScreen />;

  const latestClaim = new Map<string, string>();
  for (const claim of claims) if (!latestClaim.has(claim.user_platform_id)) latestClaim.set(claim.user_platform_id, claim.claimed_at);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div><p className="eyebrow">BONUS ORGANIZER</p><div className="wordmark">Sweep<span>Riot</span></div></div>
        <div className="account"><span>{session.user.email}</span><button className="quiet" onClick={() => supabase.auth.signOut()}>Sign out</button></div>
      </header>
      <section className="intro">
        <div><p className="eyebrow">YOUR DASHBOARD</p><h1>Keep the bonus chaos organized.</h1><p className="muted">Track the platforms you follow and record claims after completing them yourself.</p></div>
        <div className="summary"><strong>{mine.length}</strong><span>Platforms in your lineup</span></div>
      </section>
      {message && <p className="notice" role="status">{message}</p>}
      <div className="dashboard-grid">
        <section className="panel lineup-panel">
          <div className="section-heading"><div><p className="eyebrow">PERSONAL TRACKER</p><h2>My platforms</h2></div></div>
          {mine.length === 0 ? <p className="muted">Your lineup is empty. Add a platform from the directory or create a custom entry.</p> : (
            <div className="platform-list">
              {mine.map(item => {
                const catalogItem = item.platform_catalog;
                const name = catalogItem?.name || item.custom_name || "Unnamed platform";
                const url = catalogItem?.website_url || item.custom_website_url || "#";
                const claimedAt = latestClaim.get(item.id);
                const confidence = catalogItem?.schedule_confidence || "unverified";
                return <article className="platform-row" key={item.id}>
                  <div className="platform-main"><h3>{name}</h3><a href={url} target="_blank" rel="noreferrer">Official website ↗</a><p className="small muted">{confidence === "verified" ? "Schedule verified" : confidence === "estimated" ? "Schedule estimated" : "Schedule unverified"}{catalogItem?.schedule_timezone ? " · " + catalogItem.schedule_timezone : ""}</p></div>
                  <div className="platform-action">{claimedAt ? <span className="status">Last claimed {new Date(claimedAt).toLocaleDateString()}</span> : <span className="status pending">No claim recorded</span>}<button className="secondary" disabled={busy} onClick={() => recordClaim(item.id)}>Record claim</button></div>
                </article>;
              })}
            </div>
          )}
        </section>
        <section className="panel">
          <p className="eyebrow">SHARED DIRECTORY</p><h2>Add a platform</h2>
          {platforms.length ? <form className="stack" onSubmit={addDirectoryPlatform}>
            <label>Approved platforms<select required value={platformId} onChange={e => setPlatformId(e.target.value)}><option value="">Choose a platform</option>{platforms.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <button className="primary" disabled={busy || !platformId}>Add to my lineup</button>
          </form> : <p className="muted">The shared directory is being populated. You can add a custom entry below.</p>}
          <div className="rule" />
          <h3>Custom platform</h3>
          <form className="stack" onSubmit={addCustomPlatform}>
            <label>Platform name<input required value={customName} onChange={e => setCustomName(e.target.value)} /></label>
            <label>Official website URL<input type="url" placeholder="https://example.com" required value={customUrl} onChange={e => setCustomUrl(e.target.value)} /></label>
            <button className="secondary" disabled={busy}>Save custom platform</button>
          </form>
        </section>
        <section className="panel">
          <p className="eyebrow">COMMUNITY</p><h2>Suggest a platform</h2>
          <p className="muted">Submissions stay private to you and moderators until approved for the shared directory.</p>
          <form className="stack" onSubmit={submitPlatform}>
            <label>Platform name<input required value={submissionName} onChange={e => setSubmissionName(e.target.value)} /></label>
            <label>Official website URL<input type="url" placeholder="https://example.com" required value={submissionUrl} onChange={e => setSubmissionUrl(e.target.value)} /></label>
            <label>Notes (optional)<textarea rows={3} value={submissionDetails} onChange={e => setSubmissionDetails(e.target.value)} /></label>
            <button className="secondary" disabled={busy}>Submit for review</button>
          </form>
        </section>
        {isAdmin && <section className="panel admin-panel">
          <p className="eyebrow">ADMIN</p><h2>Directory review queue</h2>
          {submissions.length === 0 ? <p className="muted">No pending submissions.</p> : submissions.map(item => <article className="review-row" key={item.id}>
            <div><h3>{item.name}</h3><a href={item.website_url} target="_blank" rel="noreferrer">{item.website_url}</a>{item.details && <p className="small muted">{item.details}</p>}</div>
            <div className="review-actions"><button className="secondary" disabled={busy} onClick={() => reviewSubmission(item.id, "approve")}>Approve</button><button className="quiet" disabled={busy} onClick={() => reviewSubmission(item.id, "reject")}>Reject</button></div>
          </article>)}
        </section>}
      </div>
      <footer className="footer">SweepRiot is an independent organization tool. You visit each platform and complete all claims yourself. Schedules may be unverified or change without notice.</footer>
    </main>
  );
}
