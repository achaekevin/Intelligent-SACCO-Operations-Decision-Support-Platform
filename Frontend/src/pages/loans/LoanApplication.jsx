import { useState, useMemo, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Check } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import { FormField, TextInput, SelectInput } from '../../components/forms/FormField'
import Button from '../../components/common/Button'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES, classNames } from '../../utils/format'
import { applyServerValidationErrors, createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'
import {
  normalizeKenyanNationalId,
  normalizeKenyanKraPin,
  validateKenyanNationalId,
  validateKenyanKraPin,
  validateIdentityPair,
} from '../../utils/kenyanIdentity'

const STEPS = ['Loan Details', 'Guarantors', 'Review & Submit']

const schema = yup.object({
  memberId: yup.string().required('Select an active borrower'),
  loanProductId: yup.string().required('Select a loan product'),
  principalAmount: yup.number().typeError('Enter an amount').positive('Must be positive').required('Amount is required'),
  termMonths: yup.number().typeError('Enter a term').positive().integer().required('Term is required'),
  purpose: yup.string().min(10, 'Describe the purpose (at least 10 characters)').required('Purpose is required'),
  nationalId: yup
    .string()
    .required('Kenyan National ID number is required')
    .test('kenyan-id', 'Enter a valid Kenyan National ID (7-9 digits)', function (val) {
      const check = validateKenyanNationalId(val)
      return check.valid ? true : this.createError({ message: check.message })
    }),
  kraPin: yup
    .string()
    .required('Kenyan KRA PIN is required')
    .test('kenyan-kra', 'Enter a valid Kenyan KRA PIN (e.g. A014982736K)', function (val) {
      const check = validateKenyanKraPin(val)
      if (!check.valid) return this.createError({ message: check.message })
      const { nationalId } = this.parent
      if (nationalId) {
        const pair = validateIdentityPair(nationalId, check.normalized)
        if (!pair.valid) return this.createError({ message: pair.message })
      }
      return true
    }),
  guarantor1: yup.string().nullable(),
  guarantor1Amount: yup.number().nullable(),
})

const LoanApplication = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const prefill = location.state || {}
  const [step, setStep] = useState(0)
  const [members, setMembers] = useState([])
  const [products, setProducts] = useState([])
  const [submitError, setSubmitError] = useState(null)

  const { register, handleSubmit, watch, trigger, setError, setValue, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      memberId: prefill.memberId ? String(prefill.memberId) : '',
      loanProductId: prefill.loanProductId ? String(prefill.loanProductId) : '',
      principalAmount: prefill.principalAmount ? Number(prefill.principalAmount) : '',
      termMonths: 12,
    },
  })

  useEffect(() => {
    Promise.all([
      api.get('/api/v1/members', { params: { limit: 100, status: 'active' } }),
      api.get('/api/v1/loans/products'),
    ])
      .then(([mRes, pRes]) => {
        const memberList = mRes.data?.data || []
        const productList = pRes.data?.data || []
        setMembers(memberList)
        setProducts(productList)
        if (prefill.memberId && memberList.some((m) => String(m.id) === String(prefill.memberId))) {
          setValue('memberId', String(prefill.memberId))
        }
        if (prefill.loanProductId && productList.some((p) => String(p.id) === String(prefill.loanProductId))) {
          setValue('loanProductId', String(prefill.loanProductId))
        }
        if (prefill.principalAmount) {
          setValue('principalAmount', Number(prefill.principalAmount))
        }
      })
      .catch((err) => {
        const parsed = parseApiError(err)
        setSubmitError(parsed)
        toast.error(formatErrorMessage(parsed, 'Failed to load members or loan products'))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const watched = watch()
  const selectedProduct = products.find((p) => p.id === watched.loanProductId)
  const selectedMember = members.find((m) => m.id === watched.memberId)

  useEffect(() => {
    if (!selectedMember) return
    const validId = selectedMember.nationalId && validateKenyanNationalId(selectedMember.nationalId).valid
      ? normalizeKenyanNationalId(selectedMember.nationalId)
      : ''
    const validKra = selectedMember.kraPin && validateKenyanKraPin(selectedMember.kraPin).valid
      ? normalizeKenyanKraPin(selectedMember.kraPin)
      : ''
    setValue('nationalId', validId)
    setValue('kraPin', validKra)
  }, [selectedMember, setValue])

  const emi = useMemo(() => {
    const principal = Number(watched.principalAmount) || 0
    const rate = (Number(selectedProduct?.interestRate || 12)) / 100 / 12
    const n = Number(watched.termMonths) || 1
    if (!principal || !rate) return principal / (n || 1)
    return (principal * rate * Math.pow(1 + rate, n)) / (Math.pow(1 + rate, n) - 1)
  }, [watched.principalAmount, watched.termMonths, selectedProduct])

  const next = async () => {
    const fieldsByStep = [
      ['memberId', 'loanProductId', 'principalAmount', 'termMonths', 'purpose', 'nationalId', 'kraPin'],
      [],
    ]
    const valid = await trigger(fieldsByStep[step])
    if (valid) setStep((s) => s + 1)
  }

  const onSubmit = async (data) => {
    setSubmitError(null)
    try {
      const res = await api.post('/api/v1/loans/apply', {
        memberId: data.memberId,
        loanProductId: data.loanProductId,
        principalAmount: Number(data.principalAmount),
        termMonths: Number(data.termMonths),
        purpose: data.purpose,
        nationalId: normalizeKenyanNationalId(data.nationalId),
        kraPin: normalizeKenyanKraPin(data.kraPin),
        disbursementMethod: 'account_credit',
        intakeChannel: 'STAFF_ASSISTED',
      }, {
        headers: {
          'Idempotency-Key': createIdempotencyKey('LOANAPP'),
        },
      })

      const createdLoan = res.data?.data
      if (data.guarantor1 && createdLoan?.id) {
        try {
          await api.post(`/api/v1/loans/${createdLoan.applicationId || createdLoan.id}/guarantors`, {
            memberId: data.guarantor1,
            amountGuaranteed: Number(data.guarantor1Amount || Math.round(Number(data.principalAmount) * 0.5)),
          })
        } catch (guarantorErr) {
          toast.warning(
            formatErrorMessage(guarantorErr, 'Loan submitted, but primary guarantor could not be attached. Add the guarantor on the loan detail screen.')
          )
        }
      }

      toast.success(`Loan application ${createdLoan?.loanNumber || ''} submitted`)
      navigate(`/loans/${createdLoan?.id || ''}`)
    } catch (err) {
      const parsed = applyServerValidationErrors(err, setError)
      setSubmitError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to submit loan application'))
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title="Register Loan Application" subtitle="Submit borrower application for appraisal and approval" />
      {submitError && <InlineErrorAlert error={submitError} className="mb-4" />}

      <div className="flex items-center gap-2 mb-6">
        {STEPS.map((label, i) => (
          <div key={label} className="flex items-center gap-2 flex-1">
            <div className={classNames(
              'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
              i < step ? 'bg-success text-white' : i === step ? 'bg-[#493326] text-white' : 'bg-ink-100 text-ink-500'
            )}>
              {i < step ? <Check size={14} /> : i + 1}
            </div>
            <span className={classNames('text-xs font-medium hidden sm:inline', i === step ? 'text-[#292521] font-bold' : 'text-ink-400')}>
              {label}
            </span>
            {i < STEPS.length - 1 && <div className="h-px flex-1 bg-ink-100" />}
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="bg-white rounded-2xl p-6 shadow-card border border-[#E8E1D8]">
        {step === 0 && (
          <div className="space-y-4">
            <FormField label="Borrower Member" required error={errors.memberId?.message}>
              <SelectInput {...register('memberId')} error={errors.memberId?.message}>
                <option value="">Select active member...</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.firstName} {m.lastName} ({m.memberNumber})</option>
                ))}
              </SelectInput>
            </FormField>
            <FormField label="Loan Product" required error={errors.loanProductId?.message}>
              <SelectInput {...register('loanProductId')} error={errors.loanProductId?.message}>
                <option value="">Select loan product...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.interestRate}% · Max {formatKES(p.maxAmount)})</option>
                ))}
              </SelectInput>
            </FormField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Principal Amount (KES)" required error={errors.principalAmount?.message}>
                <TextInput type="number" {...register('principalAmount')} error={errors.principalAmount?.message} />
              </FormField>
              <FormField label="Term (months)" required error={errors.termMonths?.message}>
                <TextInput type="number" {...register('termMonths')} error={errors.termMonths?.message} />
              </FormField>
            </div>
            <FormField label="Loan Purpose" required error={errors.purpose?.message}>
              <TextInput {...register('purpose')} placeholder="e.g. Working capital, land acquisition, school fees" error={errors.purpose?.message} />
            </FormField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Borrower Kenyan National ID" required error={errors.nationalId}>
                <TextInput
                  {...register('nationalId')}
                  maxLength={9}
                  inputMode="numeric"
                  placeholder="e.g. 31849205 (7-9 digits)"
                  error={errors.nationalId}
                />
              </FormField>
              <FormField label="Borrower Kenyan KRA PIN" required error={errors.kraPin}>
                <TextInput
                  {...register('kraPin')}
                  maxLength={11}
                  placeholder="e.g. A014982736K (11 characters)"
                  style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                  error={errors.kraPin}
                />
              </FormField>
            </div>
            {emi > 0 && (
              <div className="rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] p-4 flex items-center justify-between text-sm">
                <span className="text-[#493326] font-medium">Estimated Monthly Installment</span>
                <span className="font-bold text-[#292521]">{formatKES(emi)}</span>
              </div>
            )}
            {selectedProduct?.requiredDocuments?.length > 0 && (
              <div className="rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] p-4 text-xs space-y-1.5">
                <p className="font-bold text-[#493326]">Required Document Checklist ({selectedProduct.name})</p>
                <ul className="list-disc pl-4 space-y-0.5 text-[#746C64]">
                  {selectedProduct.requiredDocuments.map((doc) => (
                    <li key={doc.type}>
                      {doc.label} <span className="font-semibold">({doc.required ? 'Required' : 'Optional'})</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-[#746C64]">Attachments can be uploaded right after submitting the application.</p>
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <p className="text-xs text-[#746C64]">Optionally nominate an internal SACCO guarantor (excluding borrower). You may also add collateral &amp; guarantors after registration.</p>
            <FormField label="Primary Guarantor" error={errors.guarantor1?.message}>
              <SelectInput {...register('guarantor1')}>
                <option value="">Optional: assign guarantor later</option>
                {members.filter((m) => m.id !== watched.memberId).map((m) => (
                  <option key={m.id} value={m.id}>{m.firstName} {m.lastName} ({m.memberNumber})</option>
                ))}
              </SelectInput>
            </FormField>
            <FormField label="Guaranteed Amount (KES)">
              <TextInput type="number" {...register('guarantor1Amount')} placeholder="Defaults to 50% of principal" />
            </FormField>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-sm">
            <h3 className="font-semibold text-[#292521]">Confirm Loan Application</h3>
            <div className="bg-[#FAF7F1] rounded-xl p-4 space-y-2 border">
              <div className="flex justify-between"><span className="text-[#746C64]">Borrower</span><span className="font-bold">{selectedMember ? `${selectedMember.firstName} ${selectedMember.lastName}` : '—'}</span></div>
              <div className="flex justify-between"><span className="text-[#746C64]">National ID / KRA PIN</span><span className="font-mono font-bold">{normalizeKenyanNationalId(watched.nationalId)} · {normalizeKenyanKraPin(watched.kraPin)}</span></div>
              <div className="flex justify-between"><span className="text-[#746C64]">Product</span><span className="font-bold">{selectedProduct?.name}</span></div>
              <div className="flex justify-between"><span className="text-[#746C64]">Amount</span><span className="font-bold">{formatKES(watched.principalAmount)}</span></div>
              <div className="flex justify-between"><span className="text-[#746C64]">Term</span><span className="font-bold">{watched.termMonths} months</span></div>
              <div className="flex justify-between"><span className="text-[#746C64]">Purpose</span><span>{watched.purpose}</span></div>
              <div className="flex justify-between"><span className="text-[#746C64]">Est. Monthly Installment</span><span className="font-bold text-[#493326]">{formatKES(emi)}</span></div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between mt-6 pt-5 border-t border-[#E8E1D8]">
          {step > 0 ? <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)}>Back</Button> : <div />}
          {step < 2 ? (
            <Button type="button" onClick={next}>Next Step</Button>
          ) : (
            <Button type="submit" loading={isSubmitting}>Submit Application</Button>
          )}
        </div>
      </form>
    </div>
  )
}

export default LoanApplication
