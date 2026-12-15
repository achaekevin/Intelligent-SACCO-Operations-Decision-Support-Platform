import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { useNavigate, useParams } from 'react-router-dom'
import { useDispatch } from 'react-redux'
import { toast } from 'react-toastify'
import { ArrowLeft } from 'lucide-react'
import api from '../../services/api'
import { formatErrorMessage } from '../../utils/apiError'
import PageHeader from '../../components/common/PageHeader'
import { FormField, TextInput } from '../../components/forms/FormField'
import Button from '../../components/common/Button'
import EmptyState from '../../components/common/EmptyState'
import { fetchMembers } from '../../redux/slices/membersSlice'

const schema = yup.object({
  firstName: yup.string().min(2, 'First name is too short').required('First name is required'),
  lastName: yup.string().min(2, 'Last name is too short').required('Last name is required'),
  email: yup.string().email('Enter a valid email').nullable(),
  phone: yup.string().required('Phone number is required'),
  address: yup.string().nullable(),
  county: yup.string().nullable(),
  occupation: yup.string().nullable(),
  employer: yup.string().nullable(),
})

const EditMember = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const [member, setMember] = useState(null)
  const [loading, setLoading] = useState(true)

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      address: '',
      county: '',
      occupation: '',
      employer: '',
    },
  })

  useEffect(() => {
    let active = true
    const loadMember = async () => {
      try {
        const res = await api.get(`/api/v1/members/${id}`)
        const data = res.data?.data
        if (active && data) {
          setMember(data)
          reset({
            firstName: data.firstName || '',
            lastName: data.lastName || '',
            email: data.email || '',
            phone: data.phone || '',
            address: data.address || '',
            county: data.county || '',
            occupation: data.occupation || '',
            employer: data.employer || '',
          })
        }
      } catch (err) {
        if (active) {
          toast.error(formatErrorMessage(err, 'Failed to load member details'))
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    loadMember()
    return () => { active = false }
  }, [id, reset])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#493326]" />
      </div>
    )
  }

  if (!member) {
    return <EmptyState title="Member not found" description="This member may have been removed." />
  }

  const onSubmit = async (data) => {
    try {
      await api.put(`/api/v1/members/${id}`, {
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        email: data.email ? data.email.trim() : null,
        phone: data.phone.trim(),
        address: data.address || '',
        county: data.county || '',
        occupation: data.occupation || '',
        employer: data.employer || '',
      })
      toast.success('Member details updated')
      dispatch(fetchMembers())
      navigate(`/members/${id}`)
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to update member details'))
    }
  }

  return (
    <div>
      <button onClick={() => navigate(`/members/${id}`)} className="flex items-center gap-1.5 text-sm text-ink-500 dark:text-ink-300 hover:text-[#493326] mb-4">
        <ArrowLeft size={15} /> Back to member
      </button>
      <PageHeader title="Edit Member" subtitle={member.memberNumber} />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="bg-white dark:bg-ink-800 rounded-2xl p-6 shadow-card border border-ink-50 dark:border-ink-700 max-w-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
          <FormField label="First name" error={errors.firstName} required>
            <TextInput register={register} name="firstName" error={errors.firstName} />
          </FormField>
          <FormField label="Last name" error={errors.lastName} required>
            <TextInput register={register} name="lastName" error={errors.lastName} />
          </FormField>
          <FormField label="Email address" error={errors.email}>
            <TextInput register={register} name="email" type="email" error={errors.email} />
          </FormField>
          <FormField label="Phone number" error={errors.phone} required>
            <TextInput register={register} name="phone" error={errors.phone} />
          </FormField>
          <FormField label="Address" error={errors.address}>
            <TextInput register={register} name="address" error={errors.address} />
          </FormField>
          <FormField label="County" error={errors.county}>
            <TextInput register={register} name="county" error={errors.county} />
          </FormField>
          <FormField label="Occupation" error={errors.occupation}>
            <TextInput register={register} name="occupation" error={errors.occupation} />
          </FormField>
          <FormField label="Employer" error={errors.employer}>
            <TextInput register={register} name="employer" error={errors.employer} />
          </FormField>
        </div>
        <div className="flex items-center gap-3 mt-2">
          <Button type="submit" loading={isSubmitting}>Save Changes</Button>
          <Button type="button" variant="outline" onClick={() => navigate(`/members/${id}`)}>Cancel</Button>
        </div>
      </form>
    </div>
  )
}

export default EditMember
