import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useLoginPage } from "../hooks/useLoginPage";
import loginImage from "../assets/23d74f35-26f6-49bd-9d7a-06996653420f (1).png";
import logo from "../assets/Logos PNG - Vai Ter Play_Logotipo-02 (1).png";
import styles from "./LoginPage.module.css";

export default function LoginPage() {
  const {
    email,
    setEmail,
    senha,
    setSenha,
    lembrarMe,
    setLembrarMe,
    erro,
    tipoErro,
    carregando,
    mostrarSenha,
    toggleMostrarSenha,
    inputEmailRef,
    handleSubmit,
    goEsqueciSenha,
    goHome,
  } = useLoginPage();

  const erroVariante =
    tipoErro === "aviso"
      ? styles["login-error-aviso"]
      : tipoErro === "info"
        ? styles["login-error-info"]
        : styles["login-error-erro"];

  return (
    <div className={styles["login-page-wrapper"]}>
      <div className={styles["login-image-section"]}>
        <img
          src={loginImage}
          alt="Área de login VaiTerPlay - Sistema de agendamento de quadras"
        />
      </div>

      <div className={styles["login-form-section"]}>
        <div className={styles["login-content"]}>
          <div className={styles["login-header"]}>
            <img src={logo} alt="VaiTerPlay" className={styles["login-logo"]} />
            <h2 className={styles["login-title"]}>Área do Gestor</h2>
            <p className={styles["login-subtitle"]}>Entre com suas credenciais para acessar o painel</p>
          </div>

          <div className={styles["login-card"]}>
            {erro && (
              <div className={`${styles["login-error"]} ${erroVariante}`}>{erro}</div>
            )}

            <form onSubmit={handleSubmit} className={styles["login-form"]}>
              <div className={styles["form-field"]}>
                <label htmlFor="email" className={styles["form-label"]}>
                  Email
                </label>
                <div className={styles["input-wrapper"]}>
                  <Mail className={styles["input-icon"]} size={20} aria-hidden />
                  <input
                    ref={inputEmailRef}
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Digite seu e-mail"
                    className={styles["form-input"]}
                    required
                    disabled={carregando}
                    autoComplete="email"
                  />
                </div>
              </div>

              <div className={styles["form-field"]}>
                <label htmlFor="senha" className={styles["form-label"]}>
                  Senha
                </label>
                <div className={styles["input-wrapper"]}>
                  <Lock className={styles["input-icon"]} size={20} aria-hidden />
                  <input
                    id="senha"
                    name="senha"
                    type={mostrarSenha ? "text" : "password"}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Digite sua senha"
                    className={`${styles["form-input"]} ${styles["form-input-password"]}`}
                    required
                    disabled={carregando}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={toggleMostrarSenha}
                    className={styles["password-toggle"]}
                    disabled={carregando}
                    title={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                    aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                  >
                    {mostrarSenha ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>

              <div className={styles["form-options"]}>
                <div className={styles["checkbox-wrapper"]}>
                  <input
                    id="remember"
                    name="remember"
                    type="checkbox"
                    checked={lembrarMe}
                    onChange={(e) => setLembrarMe(e.target.checked)}
                    disabled={carregando}
                    className={styles["checkbox-input"]}
                  />
                  <label htmlFor="remember" className={styles["checkbox-label"]}>
                    Lembrar-me
                  </label>
                </div>

                <button
                  type="button"
                  onClick={goEsqueciSenha}
                  className={styles["forgot-password-link"]}
                  disabled={carregando}
                >
                  Esqueceu a senha?
                </button>
              </div>

              <button type="submit" disabled={carregando} className={styles["btn-entrar"]}>
                {carregando ? "Entrando..." : "Entrar"}
              </button>

              <div className={styles["form-divider"]}>
                <span>ou</span>
              </div>

              <button type="button" onClick={goHome} disabled={carregando} className={styles["btn-voltar"]}>
                Voltar para o site
              </button>
            </form>
          </div>

          <div className={styles["login-footer"]}>
            <p>
              Ainda não tem uma conta?{" "}
              <button type="button" onClick={goHome} className={styles["demo-link"]}>
                Solicite uma demonstração
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
