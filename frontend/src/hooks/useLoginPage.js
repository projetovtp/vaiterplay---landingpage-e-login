import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function normalizarMensagemErro(err) {
  const msg =
    err?.response?.data?.error ||
    err?.message ||
    "Falha no login. Verifique email/senha e tente novamente.";

  const s = String(msg).toLowerCase();

  if (s.includes("senha") && (s.includes("invál") || s.includes("incorre") || s.includes("errad"))) {
    return {
      tipo: "erro",
      titulo: "Senha incorreta",
      texto: 'A senha informada não confere. Tente novamente ou clique em "Esqueci minha senha".',
      raw: msg,
    };
  }

  if (s.includes("email") && (s.includes("invál") || s.includes("não encontrado") || s.includes("nao encontrado"))) {
    return {
      tipo: "erro",
      titulo: "E-mail não encontrado",
      texto: "Esse e-mail não está cadastrado. Verifique se digitou corretamente.",
      raw: msg,
    };
  }

  if (s.includes("bloque") || s.includes("inativ") || s.includes("desativ")) {
    return {
      tipo: "aviso",
      titulo: "Acesso bloqueado",
      texto: "Seu acesso está bloqueado/inativo. Fale com o administrador para liberar.",
      raw: msg,
    };
  }

  if (s.includes("trocar") && s.includes("senha")) {
    return {
      tipo: "info",
      titulo: "Troca de senha necessária",
      texto: "Para continuar, você precisa redefinir sua senha.",
      raw: msg,
    };
  }

  return {
    tipo: "erro",
    titulo: "Não foi possível entrar",
    texto: msg,
    raw: msg,
  };
}

/**
 * Estado, validação e envio do formulário de login; foco inicial no e-mail.
 */
export function useLoginPage() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [lembrarMe, setLembrarMe] = useState(false);
  const [erro, setErro] = useState("");
  const [tipoErro, setTipoErro] = useState("erro");
  const [carregando, setCarregando] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);

  const navigate = useNavigate();
  const { login } = useAuth();
  const inputEmailRef = useRef(null);

  useEffect(() => {
    inputEmailRef.current?.focus?.();
  }, []);

  const toggleMostrarSenha = useCallback(() => {
    setMostrarSenha((v) => !v);
  }, []);

  const goEsqueciSenha = useCallback(() => navigate("/esqueci-senha"), [navigate]);

  const goHome = useCallback(() => navigate("/"), [navigate]);

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();

      setErro("");
      setTipoErro("erro");
      setCarregando(true);

      try {
        const emailNorm = String(email || "").trim().toLowerCase();

        if (!emailNorm) {
          setTipoErro("erro");
          setErro("Informe seu e-mail.");
          setCarregando(false);
          inputEmailRef.current?.focus?.();
          return;
        }

        if (!senha) {
          setTipoErro("erro");
          setErro("Informe sua senha.");
          setCarregando(false);
          return;
        }

        const usuario = await login(emailNorm, senha);

        if (usuario?.precisa_trocar_senha) {
          navigate("/trocar-senha");
          return;
        }

        if (usuario?.tipo === "admin") {
          navigate("/admin");
        } else if (usuario?.tipo === "gestor") {
          navigate("/gestor");
        } else {
          navigate("/");
        }
      } catch (err) {
        console.error(err);
        const info = normalizarMensagemErro(err);
        setTipoErro(info.tipo);
        setErro(`${info.titulo}: ${info.texto}`);
      } finally {
        setCarregando(false);
      }
    },
    [email, senha, login, navigate]
  );

  return {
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
  };
}
