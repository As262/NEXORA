import { BrowserRouter } from 'react-router-dom'
import { NexoraProvider } from './context/NexoraContext'
import { AppRoutes } from './routes/AppRoutes'

export default function App() {
  return (
    <NexoraProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </NexoraProvider>
  )
}
