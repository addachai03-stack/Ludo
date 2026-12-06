/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * JOMY CONTROLLER BUSINESS — PUBLIC PRODUCT INFORMATION, PLANS & INQUIRY PORTAL (/jomy-product)
 * Separate from the public Ludo game experience (/).
 * Showcases configurable product plans, authorized sandbox integration specs,
 * and allows prospective buyers/studios to contact JOMY and submit purchase/trial inquiries.
 */

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Cpu,
  Sliders,
  Smartphone,
  CheckCircle2,
  Send,
  Lock,
  Layers,
  ArrowRight,
  Building2,
  Mail,
  User,
  Phone,
  FileText,
} from 'lucide-react';

interface ProductPlan {
  id: string;
  tier: 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME';
  title: string;
  subtitle: string;
  durationLabel: string;
  maxDevices: number;
  pricingNotice: string;
  features: string[];
  compatibilityScope: string;
  available: boolean;
}

export const JomyProductPage: React.FC = () => {
  const [plans, setPlans] = useState<ProductPlan[]>([]);
  const [authorizedPolicy, setAuthorizedPolicy] = useState<string>(
    'JOMY Controller integrates exclusively with LUDO MASTER Private Sandbox Rooms or developer-authorized test environments. It never modifies third-party game memory or manipulates public competitive matches.'
  );
  const [loadingPlans, setLoadingPlans] = useState<boolean>(true);

  // Inquiry Form State
  const [buyerName, setBuyerName] = useState<string>('');
  const [buyerEmail, setBuyerEmail] = useState<string>('');
  const [contactHandle, setContactHandle] = useState<string>('');
  const [organization, setOrganization] = useState<string>('');
  const [requestedTier, setRequestedTier] = useState<
    'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME'
  >('MONTHLY');
  const [requestedDevices, setRequestedDevices] = useState<number>(2);
  const [useCase, setUseCase] = useState<
    'LUDO_MASTER_SANDBOX' | 'QA_DEVICE_TESTING' | 'AUTHORIZED_INTEGRATION'
  >('LUDO_MASTER_SANDBOX');
  const [message, setMessage] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedInquiry, setSubmittedInquiry] = useState<{
    id: string;
    buyerEmail: string;
    requestedTier: string;
    notice: string;
  } | null>(null);

  useEffect(() => {
    const loadPlans = async () => {
      try {
        const res = await fetch('/api/public/product-plans');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.plans)) {
            setPlans(data.plans);
          }
          if (data.authorizedPolicy) {
            setAuthorizedPolicy(data.authorizedPolicy);
          }
        }
      } catch {
        // Fallback handled gracefully
      } finally {
        setLoadingPlans(false);
      }
    };
    loadPlans();
  }, []);

  const handleSelectPlan = (plan: ProductPlan) => {
    setRequestedTier(plan.tier);
    setRequestedDevices(plan.maxDevices);
    const formEl = document.getElementById('jomy-inquiry-form');
    if (formEl) {
      formEl.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/public/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerName,
          buyerEmail,
          contactHandle,
          organization,
          requestedTier,
          requestedDevices,
          useCase,
          message,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'Could not submit inquiry');
        setSubmitting(false);
        return;
      }

      setSubmittedInquiry({
        id: data.inquiry.id,
        buyerEmail: data.inquiry.buyerEmail,
        requestedTier: data.inquiry.requestedTier,
        notice: data.notice,
      });
      setBuyerName('');
      setBuyerEmail('');
      setContactHandle('');
      setOrganization('');
      setMessage('');
    } catch {
      setSubmitError('Network error connecting to JOMY Commercial Server');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#141414] text-neutral-100 font-sans">
      {/* Top Navigation Header */}
      <header className="border-b border-white/10 bg-[#141414]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2BEE34] text-black flex items-center justify-center font-bold shadow-[0_0_16px_rgba(43,238,52,0.4)]">
              <Cpu size={22} />
            </div>
            <div>
              <div className="font-['Chakra_Petch'] font-extrabold text-base sm:text-lg text-white uppercase tracking-wider">
                JOMY CONTROLLER <span className="text-[#2BEE34]">COMMERCIAL SUITE</span>
              </div>
              <div className="text-[11px] font-mono text-neutral-400">
                Authorized Sandbox Testing · Multi-Device Pairing · Tenant-Isolated Licensing
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href="/controller"
              className="px-4 py-2 rounded-xl bg-[#1A1A22] hover:bg-neutral-800 border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-['Chakra_Petch'] font-bold uppercase tracking-wider flex items-center gap-1.5"
            >
              <Lock size={13} />
              <span>Customer Portal Login</span>
            </a>
            <a
              href="#jomy-inquiry-form"
              className="px-4 py-2 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black text-xs font-['Chakra_Petch'] font-extrabold uppercase tracking-wider flex items-center gap-1.5"
            >
              <span>Contact JOMY / Request Access</span>
              <ArrowRight size={13} />
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 space-y-10">
        {/* Hero Overview */}
        <section className="rounded-3xl bg-gradient-to-b from-[#1C1C24] to-[#141418] border border-[#2BEE34]/35 p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-mono uppercase">
            <ShieldCheck size={14} />
            <span>Authorized Hardware &amp; Sandbox Testing Architecture</span>
          </div>

          <div className="max-w-3xl space-y-3">
            <h1 className="font-['Chakra_Petch'] font-extrabold text-2xl sm:text-4xl text-white uppercase tracking-wide leading-tight">
              Precision 4-Colour Ludo Sandbox Controller &amp; Multi-Device QA Platform
            </h1>
            <p className="text-sm sm:text-base text-neutral-300 leading-relaxed">
              JOMY Controller provides game studios, QA teams, and authorized private room hosts
              with dedicated controller instances, low-latency iPhone-to-Android WebSocket pairing,
              and independent <strong className="text-[#2BEE34]">RED, GREEN, YELLOW, BLUE</strong>{' '}
              sandbox dice configuration.
            </p>
          </div>

          {/* Core Architectural Capabilities */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-1.5">
              <div className="flex items-center gap-2 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-xs uppercase">
                <Sliders size={15} />
                <span>4-Colour Sandbox Matrix</span>
              </div>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Configure independent dice preferences (<span className="font-mono">RANDOM</span> or{' '}
                <span className="font-mono">1–6</span>) per colour in authorized private sandbox
                rooms for deterministic QA and gameplay verification.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-1.5">
              <div className="flex items-center gap-2 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-xs uppercase">
                <Smartphone size={15} />
                <span>iPhone + Android P2P Link</span>
              </div>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Pair an iPhone Controller with an Android Receiver or authorized Ludo room over
                authenticated WebSockets with real-time round-trip ACK telemetry.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-1.5">
              <div className="flex items-center gap-2 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-xs uppercase">
                <Layers size={15} />
                <span>Isolated Customer Portal</span>
              </div>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Every approved customer receives a unique Controller ID, isolated login credentials
                at <span className="font-mono text-white">/controller</span>, and strict server-side
                tenant isolation.
              </p>
            </div>
          </div>

          {/* Mandatory Authorized Scope & Fair-Play Compliance Box */}
          <div className="p-4 rounded-2xl bg-[#101F13] border border-[#2BEE34]/40 flex items-start gap-3">
            <ShieldCheck size={20} className="text-[#2BEE34] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-neutral-200 leading-relaxed">
              <div className="font-['Chakra_Petch'] font-bold uppercase text-[#2BEE34]">
                Authorized Integration &amp; Fair-Play Compliance Notice
              </div>
              <p>{authorizedPolicy}</p>
              <p className="text-neutral-400">
                JOMY Controller does <strong className="text-white">not</strong> bypass third-party
                game security, does <strong className="text-white">not</strong> modify external
                application memory, and never manipulates public competitive multiplayer matches.
              </p>
            </div>
          </div>
        </section>

        {/* Configurable Product Plans Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-['Chakra_Petch'] font-extrabold text-xl uppercase text-white">
                Configurable License Plans &amp; Features
              </h2>
              <p className="text-xs text-neutral-400">
                Select a license tier below to request an evaluation or commercial quote from JOMY
                Central Command. All paid activations require manual administrator verification.
              </p>
            </div>
          </div>

          {loadingPlans ? (
            <div className="p-8 rounded-2xl bg-[#1A1A22] border border-white/10 text-center text-xs font-mono text-neutral-400">
              Loading JOMY Controller Plans...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {plans.map((plan) => {
                const isSelected = requestedTier === plan.tier;
                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl p-5 border flex flex-col justify-between transition-all ${
                      isSelected
                        ? 'bg-[#18261A] border-2 border-[#2BEE34] shadow-[0_0_25px_rgba(43,238,52,0.18)]'
                        : 'bg-[#1A1A22] border-white/10 hover:border-[#2BEE34]/50'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-0.5 rounded bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] font-mono text-[10px] font-bold uppercase">
                          {plan.tier.replace('_', ' ')}
                        </span>
                        <span className="text-[11px] font-mono text-neutral-400">
                          {plan.durationLabel}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-['Chakra_Petch'] font-extrabold text-base text-white uppercase">
                          {plan.title}
                        </h3>
                        <p className="text-xs text-neutral-400 mt-0.5">{plan.subtitle}</p>
                      </div>

                      <div className="p-2.5 rounded-xl bg-[#121216] border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-neutral-400">
                          Commercial Terms
                        </div>
                        <div className="font-['Chakra_Petch'] font-bold text-xs text-[#2BEE34] mt-0.5">
                          {plan.pricingNotice}
                        </div>
                        <div className="text-[10px] font-mono text-neutral-400 mt-0.5">
                          Device Quota: Up to {plan.maxDevices} Paired Devices
                        </div>
                      </div>

                      <ul className="space-y-2 pt-1">
                        {plan.features.map((feat, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 text-xs text-neutral-300 leading-snug"
                          >
                            <CheckCircle2
                              size={13}
                              className="text-[#2BEE34] shrink-0 mt-0.5"
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-4 mt-4 border-t border-white/10 space-y-2">
                      <div className="text-[10px] text-neutral-500 leading-tight">
                        {plan.compatibilityScope}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectPlan(plan)}
                        className={`w-full py-2.5 rounded-xl font-['Chakra_Petch'] font-extrabold text-xs uppercase tracking-wider transition-all ${
                          isSelected
                            ? 'bg-[#2BEE34] text-black'
                            : 'bg-white/10 hover:bg-[#2BEE34] hover:text-black text-white'
                        }`}
                      >
                        {isSelected ? 'Selected for Inquiry' : 'Select Plan & Inquire'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Contact JOMY · Product Inquiry & Purchase Request Form */}
        <section
          id="jomy-inquiry-form"
          className="rounded-3xl bg-[#1A1A22] border border-[#2BEE34]/40 p-6 sm:p-8 shadow-2xl"
        >
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="border-b border-white/10 pb-4">
              <div className="flex items-center gap-2 text-[#2BEE34] font-['Chakra_Petch'] font-extrabold text-lg uppercase">
                <Send size={18} />
                <span>Contact JOMY · Product Inquiry &amp; License Request</span>
              </div>
              <p className="text-xs text-neutral-400 mt-1">
                Submit your details below. JOMY Super Admin reviews all requests, verifies commercial
                agreements offline, and provisions your isolated Customer Login and unique Controller
                ID. No automatic or unverified payment charges are processed on this form.
              </p>
            </div>

            {submittedInquiry ? (
              <div className="p-6 rounded-2xl bg-[#122615] border-2 border-[#2BEE34] space-y-3">
                <div className="flex items-center gap-2 text-[#2BEE34] font-['Chakra_Petch'] font-extrabold text-base uppercase">
                  <CheckCircle2 size={20} />
                  <span>Inquiry Logged in JOMY Central Command ({submittedInquiry.id})</span>
                </div>
                <p className="text-xs text-neutral-200 leading-relaxed">
                  {submittedInquiry.notice}
                </p>
                <div className="p-3 rounded-xl bg-black/40 border border-white/10 font-mono text-xs text-neutral-300 space-y-1">
                  <div>
                    Inquiry Reference: <strong className="text-[#2BEE34]">{submittedInquiry.id}</strong>
                  </div>
                  <div>
                    Buyer Email: <strong className="text-white">{submittedInquiry.buyerEmail}</strong>
                  </div>
                  <div>
                    Requested Plan:{' '}
                    <strong className="text-[#2BEE34]">{submittedInquiry.requestedTier}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubmittedInquiry(null)}
                  className="px-4 py-2 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-bold text-xs uppercase"
                >
                  Submit Another Inquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitInquiry} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase text-neutral-400 mb-1 flex items-center gap-1.5">
                      <User size={12} className="text-[#2BEE34]" />
                      <span>Full Name *</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="Your Full Name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white focus:outline-none focus:border-[#2BEE34]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase text-neutral-400 mb-1 flex items-center gap-1.5">
                      <Mail size={12} className="text-[#2BEE34]" />
                      <span>Email Address (For Customer Portal Login) *</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={buyerEmail}
                      onChange={(e) => setBuyerEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white focus:outline-none focus:border-[#2BEE34]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase text-neutral-400 mb-1 flex items-center gap-1.5">
                      <Phone size={12} className="text-[#2BEE34]" />
                      <span>Phone / WhatsApp / Telegram Contact</span>
                    </label>
                    <input
                      type="text"
                      value={contactHandle}
                      onChange={(e) => setContactHandle(e.target.value)}
                      placeholder="+91 ... or @telegram_handle"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white focus:outline-none focus:border-[#2BEE34]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase text-neutral-400 mb-1 flex items-center gap-1.5">
                      <Building2 size={12} className="text-[#2BEE34]" />
                      <span>Studio / Organization / Team Name</span>
                    </label>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder="Optional Studio or Team Name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white focus:outline-none focus:border-[#2BEE34]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase text-neutral-400 mb-1">
                      Requested License Plan
                    </label>
                    <select
                      value={requestedTier}
                      onChange={(e) =>
                        setRequestedTier(
                          e.target.value as 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME'
                        )
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-[#2BEE34]/40 text-sm text-[#2BEE34] font-bold"
                    >
                      <option value="FREE_TRIAL">FREE TRIAL (7 Days Evaluation)</option>
                      <option value="MONTHLY">MONTHLY LICENSE (30 Days)</option>
                      <option value="YEARLY">YEARLY LICENSE (365 Days)</option>
                      <option value="LIFETIME">LIFETIME COMMERCIAL LICENSE</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase text-neutral-400 mb-1">
                      Authorized Device Count
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={requestedDevices}
                      onChange={(e) => setRequestedDevices(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase text-neutral-400 mb-1">
                      Intended Authorized Use Case
                    </label>
                    <select
                      value={useCase}
                      onChange={(e) =>
                        setUseCase(
                          e.target.value as
                            | 'LUDO_MASTER_SANDBOX'
                            | 'QA_DEVICE_TESTING'
                            | 'AUTHORIZED_INTEGRATION'
                        )
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white"
                    >
                      <option value="LUDO_MASTER_SANDBOX">LUDO MASTER Private Sandbox</option>
                      <option value="QA_DEVICE_TESTING">Multi-Device QA &amp; Telemetry</option>
                      <option value="AUTHORIZED_INTEGRATION">
                        Developer-Authorized Game Integration
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-neutral-400 mb-1 flex items-center gap-1.5">
                    <FileText size={12} className="text-[#2BEE34]" />
                    <span>Project / Sandbox Requirements &amp; Inquiry Message</span>
                  </label>
                  <textarea
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your private room setup, number of colours/controllers needed, or questions for JOMY..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white focus:outline-none focus:border-[#2BEE34]"
                  />
                </div>

                {submitError && (
                  <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-red-300 text-xs">
                    {submitError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-sm uppercase tracking-wider transition-all shadow-[0_0_20px_rgba(43,238,52,0.3)]"
                >
                  {submitting
                    ? 'Submitting Inquiry to JOMY Central Command...'
                    : 'Submit Product Inquiry & Purchase Request'}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
