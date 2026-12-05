import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

export const fetchLoans = createAsyncThunk(
  'loans/fetchLoans',
  async (_, { rejectWithValue }) => {
    try {
      const token = localStorage.getItem('accessToken')
      const response = await axios.get(`${API_URL}/loans`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      return response.data.data || []
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to fetch loans')
    }
  }
)

const initialState = {
  list: [],
  loading: false,
  error: null,
  filters: { search: '', status: '', branch: '' },
}

const loansSlice = createSlice({
  name: 'loans',
  initialState,
  reducers: {
    setFilters(state, action) {
      state.filters = { ...state.filters, ...action.payload }
    },
    addLoan(state, action) {
      state.list.unshift(action.payload)
    },
    updateLoanStatus(state, action) {
      const { id, status } = action.payload
      const idx = state.list.findIndex((l) => l.id === id)
      if (idx !== -1) state.list[idx].status = status
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchLoans.pending, (state) => {
        state.loading = true
        state.error = null
      })
      .addCase(fetchLoans.fulfilled, (state, action) => {
        state.loading = false
        state.list = action.payload
      })
      .addCase(fetchLoans.rejected, (state, action) => {
        state.loading = false
        state.error = action.payload
      })
  },
})

export const { setFilters, addLoan, updateLoanStatus } = loansSlice.actions
export default loansSlice.reducer
