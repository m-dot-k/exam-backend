import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initApp } from './app/init'
import './index.css'

const root = createRoot(document.getElementById('root')!)

initApp().then(
  () =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  (error) => {
    console.error(error)
    root.render(
      <p style={{ padding: 24 }}>
        Не удалось открыть защищённое хранилище телефона. Закройте приложение и запустите его снова.
      </p>,
    )
  },
)
