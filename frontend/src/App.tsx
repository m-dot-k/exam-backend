import { BrowserRouter, Outlet, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { StudentPage } from './pages/StudentPage'
import { Dashboard } from './pages/teacher/Dashboard'
import { Directories } from './pages/teacher/Directories'
import { Layout } from './pages/teacher/Layout'
import { Login } from './pages/teacher/Login'
import { Monitor } from './pages/teacher/Monitor'
import { NotFound } from './pages/teacher/NotFound'
import { PrintTickets } from './pages/teacher/PrintTickets'
import { Report } from './pages/teacher/Report'
import { Results } from './pages/teacher/Results'
import { Settings } from './pages/teacher/Settings'
import { TestsList } from './pages/teacher/TestsList'
import { Wizard } from './pages/teacher/Wizard'

/** Кабинет преподавателя — внутри AuthProvider; страница студента — вне его. */
function TeacherRoot() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Страница студента — пока пустой роут */}
        <Route path="/t/:code" element={<StudentPage />} />

        <Route element={<TeacherRoot />}>
          <Route path="login" element={<Login />} />
          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="tests" element={<TestsList />} />
              <Route path="tests/new" element={<Wizard />} />
              <Route path="tests/:id/edit" element={<Wizard />} />
              <Route path="tests/:id/monitor" element={<Monitor />} />
              <Route path="tests/:id/report" element={<Report />} />
              <Route path="results" element={<Results />} />
              <Route path="print" element={<PrintTickets />} />
              <Route path="directories" element={<Directories />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
