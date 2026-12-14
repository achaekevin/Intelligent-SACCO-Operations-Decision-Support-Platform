import { useState } from 'react';
import { Send, CheckCircle2, Building2 } from 'lucide-react';
import { submitPublicInquiry } from './publicStats';
import { parseApiError } from '../../utils/apiError';
import InlineErrorAlert from '../errors/InlineErrorAlert';

const INQUIRY_CATEGORIES = [
  { value: 'MEMBERSHIP', label: 'New Member Onboarding & KYC' },
  { value: 'EMPLOYER_CHECKOFF', label: 'Employer Payroll Check-Off Partnership' },
  { value: 'CHAMA_GROUP', label: 'Chama / Investment Group Account' },
  { value: 'INVESTMENT', label: 'Share Capital & Fixed Deposit Inquiry' },
  { value: 'GENERAL_SUPPORT', label: 'General Member Desk Assistance' },
];

const INITIAL_FORM = {
  fullName: '',
  email: '',
  phone: '',
  employerOrChama: '',
  category: 'MEMBERSHIP',
  message: '',
  _gotcha: '',
};

const PublicInquiryForm = ({ organizationName = 'Imara SACCO', sourcePage = 'support' }) => {
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [submittedRecord, setSubmittedRecord] = useState(null);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (apiError) setApiError(null);
  };

  const validateClient = () => {
    const errors = {};
    if (form.fullName.trim().length < 2) {
      errors.fullName = 'Please enter your full name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'Please enter a valid email address.';
    }
    if (form.message.trim().length < 10) {
      errors.message = 'Please describe your inquiry in at least 10 characters.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !validateClient()) return;

    setSubmitting(true);
    setApiError(null);
    try {
      const response = await submitPublicInquiry({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || '',
        employerOrChama: form.employerOrChama.trim() || '',
        category: form.category,
        message: form.message.trim(),
        sourcePage,
        _gotcha: form._gotcha,
      });
      setSubmittedRecord(response?.data || { inquiryNumber: 'RECEIVED', status: 'NEW' });
      setForm(INITIAL_FORM);
    } catch (err) {
      const parsed = parseApiError(err);
      if (Array.isArray(parsed.fieldErrors) && parsed.fieldErrors.length > 0) {
        const mapped = {};
        parsed.fieldErrors.forEach((item) => {
          if (item?.field) mapped[item.field] = item.message;
        });
        setFieldErrors(mapped);
      }
      setApiError(parsed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="public-inquiry-desk"
      className="mt-10 rounded-xl bg-white border border-[#E8E1D8] p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E8E1D8] pb-5">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
            <Building2 size={14} aria-hidden="true" />
            Membership & Employer Check-Off Desk
          </span>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-[#1F1B18] mt-1.5">
            Contact {organizationName} before joining or enrolling your team
          </h3>
          <p className="text-sm text-[#4B433C] mt-1.5 leading-relaxed">
            Ask about individual membership documents, HR payroll check-off agreements, Chama registration, or fixed deposit terms.
          </p>
        </div>
      </div>

      {submittedRecord ? (
        <div
          role="status"
          data-testid="public-inquiry-confirmation"
          className="rounded-lg bg-[#FAF7F1] border border-[#C2A681] p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 size={22} className="text-[#493326] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h4 className="font-display text-lg font-bold text-[#1F1B18]">
                Inquiry logged with our Member Desk
              </h4>
              <p className="text-sm text-[#4B433C]">
                Reference number:{' '}
                <code className="font-mono-id font-bold text-[#493326] bg-white px-2 py-0.5 rounded border border-[#E8E1D8]">
                  {submittedRecord.inquiryNumber}
                </code>
              </p>
              <p className="text-sm text-[#4B433C]">
                Our SACCO member support team reviews new inquiries and employer check-off requests during business hours.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubmittedRecord(null)}
            className="inline-flex items-center px-4 py-2 rounded-md text-sm font-semibold border border-[#D7BE9D] bg-white text-[#493326] hover:bg-[#F3ECE2] transition-colors"
          >
            Submit Another Inquiry
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {apiError && <InlineErrorAlert error={apiError} />}

          <div className="sr-only" aria-hidden="true">
            <label htmlFor="inquiry-gotcha">Leave this field blank</label>
            <input
              id="inquiry-gotcha"
              name="_gotcha"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={form._gotcha}
              onChange={(e) => handleChange('_gotcha', e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="inquiry-full-name"
                className="block text-sm font-semibold text-[#1F1B18] mb-1.5"
              >
                Full Name *
              </label>
              <input
                id="inquiry-full-name"
                type="text"
                required
                value={form.fullName}
                onChange={(e) => handleChange('fullName', e.target.value)}
                className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#1F1B18] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#614432]"
              />
              {fieldErrors.fullName && (
                <p className="text-xs font-semibold text-[#B42318] mt-1">{fieldErrors.fullName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="inquiry-email"
                className="block text-sm font-semibold text-[#1F1B18] mb-1.5"
              >
                Email Address *
              </label>
              <input
                id="inquiry-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#1F1B18] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#614432]"
              />
              {fieldErrors.email && (
                <p className="text-xs font-semibold text-[#B42318] mt-1">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="inquiry-phone"
                className="block text-sm font-semibold text-[#1F1B18] mb-1.5"
              >
                Phone Number (Optional)
              </label>
              <input
                id="inquiry-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => handleChange('phone', e.target.value)}
                className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#1F1B18] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#614432]"
              />
            </div>

            <div>
              <label
                htmlFor="inquiry-employer-chama"
                className="block text-sm font-semibold text-[#1F1B18] mb-1.5"
              >
                Employer / Chama / Institution (Optional)
              </label>
              <input
                id="inquiry-employer-chama"
                type="text"
                value={form.employerOrChama}
                onChange={(e) => handleChange('employerOrChama', e.target.value)}
                className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#1F1B18] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#614432]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="inquiry-category"
              className="block text-sm font-semibold text-[#1F1B18] mb-1.5"
            >
              Inquiry Category *
            </label>
            <select
              id="inquiry-category"
              value={form.category}
              onChange={(e) => handleChange('category', e.target.value)}
              className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm font-semibold text-[#1F1B18] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#614432]"
            >
              {INQUIRY_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="inquiry-message"
              className="block text-sm font-semibold text-[#1F1B18] mb-1.5"
            >
              Details of Your Request *
            </label>
            <textarea
              id="inquiry-message"
              rows={4}
              required
              maxLength={2000}
              value={form.message}
              onChange={(e) => handleChange('message', e.target.value)}
              className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#1F1B18] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#614432]"
            />
            {fieldErrors.message && (
              <p className="text-xs font-semibold text-[#B42318] mt-1">{fieldErrors.message}</p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#4B433C]">
              Protected by automated spam filtering and SACCO data confidentiality rules.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md text-sm font-semibold bg-[#493326] text-[#FAF7F1] hover:bg-[#3A271C] disabled:opacity-60 transition-colors shrink-0"
            >
              <Send size={15} aria-hidden="true" />
              {submitting ? 'Sending Inquiry...' : 'Submit Inquiry'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default PublicInquiryForm;
