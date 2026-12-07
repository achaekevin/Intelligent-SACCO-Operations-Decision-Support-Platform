import * as yup from 'yup';

export const loginSchema = yup.object({
  email: yup
    .string()
    .trim()
    .email('Enter a valid email address')
    .required('Email address is required'),
  password: yup.string().required('Password is required'),
});

/**
 * Maps structured authentication errors from loginUser onto React Hook Form
 * fields (`email` / `password`) and returns the user-facing alert message.
 */
export const applyServerLoginError = (err, setError) => {
  const message =
    err?.message || 'Unable to sign in. Please check your credentials and try again.';
  const fieldErrors = Array.isArray(err?.fieldErrors) ? err.fieldErrors : [];

  let mappedField = false;
  fieldErrors.forEach((item) => {
    if (item?.field === 'email' || item?.field === 'password') {
      setError(item.field, { type: 'server', message: item.message || message });
      mappedField = true;
    }
  });

  if (!mappedField && !err?.isNetworkError) {
    const lower = message.toLowerCase();
    if (lower.includes('email') && !lower.includes('password')) {
      setError('email', { type: 'server', message });
    } else if (lower.includes('password') && !lower.includes('email')) {
      setError('password', { type: 'server', message });
    }
  }

  return message;
};
