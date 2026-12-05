import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

export const fetchNotifications = createAsyncThunk(
  'notifications/fetchNotifications',
  async (_, { rejectWithValue }) => {
    try {
      const token = localStorage.getItem('accessToken')
      const response = await axios.get(`${API_URL}/notifications?limit=20`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      return response.data.data || []
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to fetch notifications')
    }
  }
)

const initialState = {
  list: [],
  loading: false,
}

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    markAsRead(state, action) {
      const n = state.list.find((x) => x.id === action.payload)
      if (n) n.read = true
    },
    markAllAsRead(state) {
      state.list.forEach((n) => { n.read = true })
    },
    deleteNotification(state, action) {
      state.list = state.list.filter((x) => x.id !== action.payload)
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.list = action.payload
      })
  },
})

export const { markAsRead, markAllAsRead, deleteNotification } = notificationsSlice.actions
export default notificationsSlice.reducer
