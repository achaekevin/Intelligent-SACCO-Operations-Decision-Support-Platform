import React from 'react'
import ReactDOM from 'react-dom/client'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'
import { store } from './redux/store.js'
import ErrorBoundary from './components/errors/ErrorBoundary'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary scope="app" standalone>
      <Provider store={store}>
        <BrowserRouter>
          <ErrorBoundary scope="app">
            <App />
          </ErrorBoundary>
        </BrowserRouter>
      </Provider>
    </ErrorBoundary>
  </React.StrictMode>
)
