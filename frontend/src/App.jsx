import React, { useEffect, Suspense, lazy } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { setNavigate } from "./api/interceptors";
import ErrorBoundary from "./components/ui/ErrorBoundary";
import { LoadingSpinner } from "./components/ui";
import panelCss from "./index.css?raw";

import AdminLayout from "./layouts/AdminLayout";
import ResponsivePage from "./components/ResponsivePage";
import RotaPrivada from "./components/RotaPrivada";
import DeviceRouter from "./components/DeviceRouter";

// Lazy pages - Admin
const AdminDashboardPage = lazy(() => import("./pages/admin/AdminDashboardPage"));
const AdminGestoresPage = lazy(() => import("./pages/admin/AdminGestoresPage"));
const AdminEmpresasPage = lazy(() => import("./pages/admin/AdminEmpresasPage"));
const AdminQuadrasPage = lazy(() => import("./pages/admin/AdminQuadrasPage"));
const AdminAgendaPage = lazy(() => import("./pages/admin/AdminAgendaPage"));
const AdminReservasPage = lazy(() => import("./pages/admin/AdminReservasPage"));
const AdminFinanceiroPage = lazy(() => import("./pages/admin/AdminFinanceiroPage"));
const AdminRepassesPage = lazy(() => import("./pages/admin/AdminRepassesPage"));

// Lazy pages - Gestor
const GestorDashboardPage = lazy(() => import("./pages/gestor/GestorDashboardPage"));
const GestorEmpresasPage = lazy(() => import("./pages/gestor/GestorEmpresasPage"));
const GestorQuadrasPage = lazy(() => import("./pages/gestor/GestorQuadrasPage"));
const GestorQuadrasListPage = lazy(() => import("./pages/gestor/GestorQuadrasListPage"));
const GestorQuadraEditarPage = lazy(() => import("./pages/gestor/GestorQuadraEditarPage"));
const GestorEmpresaEditarPage = lazy(() => import("./pages/gestor/GestorEmpresaEditarPage"));
const GestorReservasPage = lazy(() => import("./pages/gestor/GestorReservasPage"));
const GestorFinanceiroPage = lazy(() => import("./pages/gestor/GestorFinanceiroPage"));
const GestorClientesPage = lazy(() => import("./pages/gestor/GestorClientesPage"));
const GestorRelatoriosPage = lazy(() => import("./pages/gestor/GestorRelatoriosPage"));
const GestorConfiguracoesPage = lazy(() => import("./pages/gestor/GestorConfiguracoesPage"));
const GestorConfiguracoesQuadrasPage = lazy(() => import("./pages/gestor/GestorConfiguracoesQuadrasPage"));
const GestorConfiguracoesSelecaoPage = lazy(() => import("./pages/gestor/GestorConfiguracoesSelecaoPage"));
const GestorAjudaPage = lazy(() => import("./pages/gestor/GestorAjudaPage"));
const GestorRegrasSelecaoPage = lazy(() => import("./pages/gestor/GestorRegrasSelecaoPage"));
const GestorAgendaPage = lazy(() => import("./pages/gestor/GestorAgendaPage"));
const GestorBloqueiosPage = lazy(() => import("./pages/gestor/GestorBloqueiosPage"));

// Lazy pages - Mobile
const GestorMobileMensagensPage = lazy(() => import("./pages/gestor/mobile/GestorMobileMensagensPage"));
const GestorMobileChatPage = lazy(() => import("./pages/gestor/mobile/GestorMobileChatPage"));
const GestorMobileClientesPage = lazy(() => import("./pages/gestor/mobile/GestorMobileClientesPage"));
const GestorMobileRelatoriosPage = lazy(() => import("./pages/gestor/mobile/GestorMobileRelatoriosPage"));
const GestorMobileReservasPage = lazy(() => import("./pages/gestor/mobile/GestorMobileReservasPage"));
const GestorMobileRegrasSelecaoPage = lazy(() => import("./pages/gestor/mobile/GestorMobileRegrasSelecaoPage"));
const GestorMobileAgendaPage = lazy(() => import("./pages/gestor/mobile/GestorMobileAgendaPage"));
const GestorMobileBloqueiosPage = lazy(() => import("./pages/gestor/mobile/GestorMobileBloqueiosPage"));

// Lazy pages - Auth/Public
const LoginPage = lazy(() => import("./pages/LoginPage"));
const EsqueciSenhaPage = lazy(() => import("./pages/EsqueciSenhaPage"));
const ResetarSenhaPage = lazy(() => import("./pages/ResetarSenhaPage"));
const TrocarSenhaPage = lazy(() => import("./pages/TrocarSenhaPage"));
const LandingPage = lazy(() => import("./pages/LandingPage"));

function ScopedPanelStyles() {
  const location = useLocation();

  useEffect(() => {
    const isPanelRoute =
      location.pathname.startsWith("/admin") ||
      location.pathname.startsWith("/gestor");

    const styleId = "vtp-panel-scoped-styles";
    const existing = document.getElementById(styleId);

    if (isPanelRoute) {
      if (!existing) {
        const styleTag = document.createElement("style");
        styleTag.id = styleId;
        styleTag.textContent = panelCss;
        document.head.appendChild(styleTag);
      }
      document.body.classList.add("vtp-panel-route");
    } else {
      if (existing) existing.remove();
      document.body.classList.remove("vtp-panel-route");
    }

    return () => {
      const currentPath = window.location.pathname;
      const stillPanel =
        currentPath.startsWith("/admin") || currentPath.startsWith("/gestor");

      if (!stillPanel) {
        const tag = document.getElementById(styleId);
        if (tag) tag.remove();
        document.body.classList.remove("vtp-panel-route");
      }
    };
  }, [location.pathname]);

  return null;
}

function App() {
  const navigate = useNavigate();

  useEffect(() => {
    setNavigate(navigate);
  }, [navigate]);

  return (
    <ErrorBoundary>
      <ScopedPanelStyles />

      <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          {/* Landing Page */}
          <Route path="/" element={<LandingPage />} />

          {/* Telas Públicas */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/esqueci-senha" element={<EsqueciSenhaPage />} />
          <Route path="/resetar-senha" element={<ResetarSenhaPage />} />
          <Route path="/nova-senha" element={<ResetarSenhaPage />} />
          <Route
            path="/trocar-senha"
            element={
              <RotaPrivada>
                <TrocarSenhaPage />
              </RotaPrivada>
            }
          />

          {/* ROTAS DO ADMIN (protegidas) */}
          <Route
            path="/admin"
            element={
              <RotaPrivada role="admin">
                <AdminLayout />
              </RotaPrivada>
            }
          >
            <Route index element={<AdminDashboardPage />} />
            <Route path="gestores" element={<AdminGestoresPage />} />
            <Route path="empresas" element={<AdminEmpresasPage />} />
            <Route path="quadras" element={<AdminQuadrasPage />} />
            <Route path="agenda" element={<AdminAgendaPage />} />
            <Route path="reservas" element={<AdminReservasPage />} />
            <Route path="financeiro" element={<AdminFinanceiroPage />} />
            <Route path="repasses" element={<AdminRepassesPage />} />
          </Route>

          {/* ROTAS DO GESTOR (protegidas) */}
          <Route
            path="/gestor"
            element={
              <RotaPrivada role="gestor">
                <DeviceRouter />
              </RotaPrivada>
            }
          >
            <Route index element={<GestorDashboardPage />} />

            <Route path="mensagens" element={<GestorMobileMensagensPage />} />
            <Route path="mensagens/chat/:chatId" element={<GestorMobileChatPage />} />

            <Route path="empresas" element={<GestorEmpresasPage />} />
            <Route
              path="empresas/editar/:empresaId"
              element={<GestorEmpresaEditarPage />}
            />

            <Route path="quadras" element={<GestorQuadrasListPage />} />
            <Route path="quadras/nova" element={<GestorQuadrasPage />} />
            <Route
              path="quadras/editar/:quadraId"
              element={<GestorQuadraEditarPage />}
            />

            <Route
              path="regras-de-horarios"
              element={
                <ResponsivePage
                  desktop={GestorRegrasSelecaoPage}
                  mobile={GestorMobileRegrasSelecaoPage}
                />
              }
            />
            <Route
              path="regras-de-horarios/regras"
              element={
                <ResponsivePage
                  desktop={GestorAgendaPage}
                  mobile={GestorMobileAgendaPage}
                />
              }
            />
            <Route
              path="regras-de-horarios/bloqueios"
              element={
                <ResponsivePage
                  desktop={GestorBloqueiosPage}
                  mobile={GestorMobileBloqueiosPage}
                />
              }
            />

            <Route
              path="reservas"
              element={
                <ResponsivePage
                  desktop={GestorReservasPage}
                  mobile={GestorMobileReservasPage}
                />
              }
            />

            <Route
              path="clientes"
              element={
                <ResponsivePage
                  desktop={GestorClientesPage}
                  mobile={GestorMobileClientesPage}
                />
              }
            />

            <Route
              path="relatorios"
              element={
                <ResponsivePage
                  desktop={GestorRelatoriosPage}
                  mobile={GestorMobileRelatoriosPage}
                />
              }
            />

            <Route path="financeiro" element={<GestorFinanceiroPage />} />

            <Route path="configuracoes" element={<GestorConfiguracoesSelecaoPage />} />
            <Route
              path="configuracoes/complexo"
              element={<GestorConfiguracoesPage />}
            />
            <Route
              path="configuracoes/quadras"
              element={<GestorConfiguracoesQuadrasPage />}
            />

            <Route path="ajuda" element={<GestorAjudaPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;