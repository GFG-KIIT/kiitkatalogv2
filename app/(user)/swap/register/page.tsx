'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { RegisterSwapPayload, SWAP_BRANCHES, SEMESTERS, SwapBranch } from '@/lib/types/swap';

const MAX_PREFERRED = 4;

function buildEmptyForm(email = ''): RegisterSwapPayload {
  return {
    name: '',
    email,
    phone: '',
    branch: '' as SwapBranch,
    semester: '',
    currentSection: '',
    preferredSections: [],
  };
}

export default function SwapRegisterPage() {
  const [form, setForm] = useState<RegisterSwapPayload>(buildEmptyForm());
  const [sections, setSections] = useState<string[]>([]);
  const [sectionsConfigured, setSectionsConfigured] = useState(true);
  const [loadingSections, setLoadingSections] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchingExisting, setFetchingExisting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [hasExisting, setHasExisting] = useState(false);
  const [sessionEmail, setSessionEmail] = useState('');

  const fetchSections = useCallback(async (branch: string, semester: string, resetSelections = true) => {
    if (!branch || !semester) return;
    setLoadingSections(true);
    setSections([]);
    if (resetSelections) {
      setForm(prev => ({ ...prev, currentSection: '', preferredSections: [] }));
    }
    try {
      const res = await fetch(
        `/api/swap/sections?branch=${encodeURIComponent(branch)}&semester=${encodeURIComponent(semester)}`
      );
      const data = await res.json();
      if (data.success) {
        setSections(data.data.sections);
        setSectionsConfigured(data.data.configured);
      }
    } catch {
      // ignore
    } finally {
      setLoadingSections(false);
    }
  }, []);

  const fetchExistingRequest = useCallback(async (email: string) => {
    setFetchingExisting(true);
    try {
      const res = await fetch('/api/swap/my-request', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.data) {
        const req = data.data;
        setHasExisting(true);
        setForm({
          name: req.name,
          email: req.email,
          phone: req.phone || '',
          branch: req.branch,
          semester: req.semester,
          currentSection: req.currentSection,
          preferredSections: req.preferredSections || [],
        });
        await fetchSections(req.branch, req.semester, false);
        return;
      }

      if (data.success) {
        setHasExisting(false);
        setForm(buildEmptyForm(email));
        setSections([]);
        setSectionsConfigured(true);
      }
    } catch {
      // ignore
    } finally {
      setFetchingExisting(false);
    }
  }, [fetchSections]);

  // Pre-fill email from the authenticated Auth.js session and load active request state.
  useEffect(() => {
    async function loadSessionRequest() {
      setFetchingExisting(true);
      try {
        const res = await fetch('/api/auth/session', { cache: 'no-store' });
        const session = await res.json();
        const email = session?.user?.email?.toLowerCase().trim() || '';

        if (!email) return;

        setSessionEmail(email);
        setForm(prev => ({ ...prev, email }));
        localStorage.setItem('swap_email', email);
        await fetchExistingRequest(email);
      } catch {
        // Layout-level auth handles unauthorized users.
      } finally {
        setFetchingExisting(false);
      }
    }

    loadSessionRequest();
  }, [fetchExistingRequest]);

  function handleBranchChange(branch: SwapBranch) {
    setForm(prev => ({ ...prev, branch, currentSection: '', preferredSections: [] }));
    if (form.semester) fetchSections(branch, form.semester);
  }

  function handleSemesterChange(semester: string) {
    setForm(prev => ({ ...prev, semester, currentSection: '', preferredSections: [] }));
    if (form.branch) fetchSections(form.branch, semester);
  }

  // Toggle a preferred section on/off
  function togglePreferredSection(section: string) {
    setForm(prev => {
      const current = prev.preferredSections;
      if (current.includes(section)) {
        // Remove it
        return { ...prev, preferredSections: current.filter(s => s !== section) };
      }
      if (current.length >= MAX_PREFERRED) return prev; // max reached, ignore
      return { ...prev, preferredSections: [...current, section] };
    });
  }

  async function handleSubmit() {
    setError('');
    setSuccess(false);

    if (!form.name || !form.email || !form.branch || !form.semester || !form.currentSection) {
      setError('Please fill in all required fields.');
      return;
    }

    if (form.preferredSections.length === 0) {
      setError('Select at least one preferred section.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/swap/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();

      if (!data.success) {
        setError(data.message || 'Something went wrong.');
        return;
      }

      localStorage.setItem('swap_email', form.email.toLowerCase().trim());
      await fetchExistingRequest(form.email);
      setSuccess(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleWithdraw() {
    if (!confirm('Are you sure you want to withdraw your swap request?')) return;
    setLoading(true);
    try {
      const res = await fetch('/api/swap/register', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email }),
      });
      const data = await res.json();
      if (data.success) {
        localStorage.setItem('swap_email', sessionEmail || form.email.toLowerCase().trim());
        setSuccess(false);
        setHasExisting(false);
        setForm(buildEmptyForm(sessionEmail || form.email.toLowerCase().trim()));
        setSections([]);
        setSectionsConfigured(true);
        await fetchExistingRequest(sessionEmail || form.email);
      } else {
        setError(data.message || 'Failed to withdraw request.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (fetchingExisting) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground text-sm">Loading...</p>
      </div>
    );
  }

  // Sections available for preferred (exclude current)
  const preferredOptions = sections.filter(s => s !== form.currentSection);

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-xl mx-auto px-4 py-12">

        <Link href="/swap" className="text-sm text-muted-foreground hover:text-foreground transition-colors mb-6 inline-flex items-center gap-1">
          ← Back to Section Swap
        </Link>

        <h1 className="text-2xl font-semibold text-foreground mt-4 mb-1">
          {hasExisting ? 'Update your swap request' : 'Register swap request'}
        </h1>
        <p className="text-sm text-muted-foreground mb-8">
          {hasExisting
            ? 'Your existing request will be updated with the new details.'
            : 'Fill in your details and the sections you want to swap to.'}
        </p>

        <div className="space-y-5">

          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              Full name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              placeholder="Your full name"
              className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {/* Email */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              KIIT email <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              value={form.email}
              readOnly
              placeholder="yourname@kiit.ac.in"
              className="w-full px-3 py-2.5 rounded-lg border border-border bg-muted text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <p className="text-xs text-muted-foreground mt-1">This is your signed-in KIIT email.</p>
          </div>

          {/* Phone */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              Phone number <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
              placeholder="10-digit mobile number"
              className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {/* Branch + Semester */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                Branch <span className="text-red-500">*</span>
              </label>
              <select
                value={form.branch}
                onChange={e => handleBranchChange(e.target.value as SwapBranch)}
                className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">Select branch</option>
                {SWAP_BRANCHES.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                Semester <span className="text-red-500">*</span>
              </label>
              <select
                value={form.semester}
                onChange={e => handleSemesterChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">Select semester</option>
                {SEMESTERS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          {/* Sections */}
          {form.branch && form.semester && (
            <>
              {loadingSections ? (
                <p className="text-sm text-muted-foreground">Loading sections...</p>
              ) : !sectionsConfigured || sections.length === 0 ? (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg px-4 py-3">
                  <p className="text-sm text-amber-700 dark:text-amber-400">
                    Sections for <strong>{form.branch} {form.semester}</strong> have not been configured yet.
                  </p>
                </div>
              ) : (
                <>
                  {/* Current section */}
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1.5">
                      Current section <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={form.currentSection}
                      onChange={e => setForm(p => ({
                        ...p,
                        currentSection: e.target.value,
                        preferredSections: p.preferredSections.filter(s => s !== e.target.value),
                      }))}
                      className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">Select your current section</option>
                      {sections.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>

                  {/* Preferred sections — chip selector */}
                  {form.currentSection && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-sm font-medium text-foreground">
                          Preferred sections <span className="text-red-500">*</span>
                        </label>
                        <span className={`text-xs font-medium ${form.preferredSections.length >= MAX_PREFERRED ? 'text-amber-500' : 'text-muted-foreground'}`}>
                          {form.preferredSections.length}/{MAX_PREFERRED} selected
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mb-3">
                        Select up to 4. Order of selection = your preference rank.
                      </p>

                      {/* Selected chips with rank */}
                      {form.preferredSections.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-3">
                          {form.preferredSections.map((s, i) => (
                            <button
                              key={s}
                              onClick={() => togglePreferredSection(s)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/80 transition-colors"
                            >
                              <span className="opacity-60">#{i + 1}</span>
                              {s}
                              <span className="opacity-60">×</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Available section chips */}
                      <div className="flex flex-wrap gap-2">
                        {preferredOptions
                          .filter(s => !form.preferredSections.includes(s))
                          .map(s => (
                            <button
                              key={s}
                              onClick={() => togglePreferredSection(s)}
                              disabled={form.preferredSections.length >= MAX_PREFERRED}
                              className="px-3 py-1.5 rounded-lg border border-border text-foreground text-xs font-medium hover:bg-accent hover:border-primary/40 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {s}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {error && (
            <p className="text-sm text-red-500 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg px-4 py-3">
              {error}
            </p>
          )}

          {success && (
            <p className="text-sm text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900 rounded-lg px-4 py-3">
              Request saved. You can view matches when ready.
            </p>
          )}

          <button
            onClick={handleSubmit}
            disabled={loading || sections.length === 0}
            className="w-full py-3 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Saving...' : hasExisting ? 'Update request' : 'Register request'}
          </button>

          {hasExisting && (
            <button
              onClick={handleWithdraw}
              disabled={loading}
              className="w-full py-3 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-sm font-medium hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
            >
              Withdraw my swap request
            </button>
          )}

        </div>
      </div>
    </div>
  );
}
