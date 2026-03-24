import React from "react";

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Erro capturado pelo ErrorBoundary:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            background: "#f8f9fa",
            color: "#111827",
            textAlign: "center",
          }}
        >
          <div style={{ maxWidth: 700 }}>
            <h1 style={{ fontSize: "24px", marginBottom: "12px" }}>
              Ocorreu um erro na aplicação
            </h1>

            <p style={{ marginBottom: "12px" }}>
              Tente recarregar a página.
            </p>

            <div
              style={{
                marginBottom: "16px",
                padding: "12px",
                borderRadius: "8px",
                background: "#fff",
                border: "1px solid #ddd",
                textAlign: "left",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                fontSize: "14px",
                color: "#b00020",
              }}
            >
              {this.state.error?.stack || this.state.error?.message || "Erro desconhecido"}
            </div>

            <button
              onClick={() => window.location.reload()}
              style={{
                padding: "10px 16px",
                borderRadius: "8px",
                border: "none",
                cursor: "pointer",
                background: "#111827",
                color: "#ffffff",
              }}
            >
              Recarregar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;