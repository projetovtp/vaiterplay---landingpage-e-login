import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LoadingSpinner } from "../../components/ui";
import { formatarCNPJ, formatarCEP } from "../../utils/formatters";
import { ESTADOS_BR, ESTADOS_NOME } from "../../utils/constants";
import IconArrowLeft from "../../components/icons/IconArrowLeft";
import apiClient from "../../api/client";
import { useGestorConfiguracoesPage } from "../../hooks/useGestorConfiguracoesPage";

const META_APP_ID = import.meta.env.VITE_META_APP_ID || "";
const META_CONFIG_ID = import.meta.env.VITE_META_CONFIG_ID || "";
const META_API_VERSION = import.meta.env.VITE_META_API_VERSION || "v24.0";

function parseEventPayload(raw) {
  if (!raw) return null;

  let data = raw;

  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }

  const candidates = [
    data,
    data?.data,
    data?.payload,
    data?.sessionInfo,
    data?.session_info,
    data?.current_step,
  ].filter(Boolean);

  for (const item of candidates) {
    const wabaId =
      item?.waba_id ||
      item?.whatsapp_business_account_id ||
      item?.business_account_id ||
      null;

    const phoneNumberId =
      item?.phone_number_id ||
      item?.business_phone_number_id ||
      item?.whatsapp_phone_number_id ||
      null;

    if (wabaId || phoneNumberId) {
      return {
        waba_id: wabaId ? String(wabaId) : null,
        phone_number_id: phoneNumberId ? String(phoneNumberId) : null,
      };
    }
  }

  return null;
}

const GestorConfiguracoesPage = () => {
  const navigate = useNavigate();
  const {
    salvando,
    mensagemSucesso,
    mensagemErro,
    carregando,
    dadosComplexo,
    dadosFinanceiros,
    setDadosFinanceiros,
    updateComplexo,
    handleLogoChange,
    handleSalvarDadosComplexo,
    handleSalvarEndereco,
    handleSalvarDadosFinanceiros,
  } = useGestorConfiguracoesPage();

  const [sdkMetaPronto, setSdkMetaPronto] = useState(false);
  const [conectandoWhatsApp, setConectandoWhatsApp] = useState(false);
  const [mensagemMetaErro, setMensagemMetaErro] = useState("");
  const [mensagemMetaSucesso, setMensagemMetaSucesso] = useState("");

  const codeRef = useRef(null);
  const sessionInfoRef = useRef({
    waba_id: null,
    phone_number_id: null,
  });
  const requestSentRef = useRef(false);

  const limparMensagensMeta = useCallback(() => {
    setMensagemMetaErro("");
    setMensagemMetaSucesso("");
  }, []);

  const mostrarSucessoMeta = useCallback((mensagem) => {
    setMensagemMetaSucesso(mensagem);
    window.setTimeout(() => setMensagemMetaSucesso(""), 4000);
  }, []);

  const mostrarErroMeta = useCallback((mensagem) => {
    setMensagemMetaErro(mensagem);
  }, []);

  const inicializarFacebookSdk = useCallback(async () => {
    if (window.FB) {
      try {
        window.FB.init({
          appId: META_APP_ID,
          cookie: true,
          xfbml: false,
          version: META_API_VERSION,
        });
      } catch (error) {
        console.error("[META/SDK] FB.init falhou:", error);
      }
      setSdkMetaPronto(true);
      return;
    }

    const scriptExistente = document.getElementById("facebook-jssdk-vtp");

    if (scriptExistente) {
      await new Promise((resolve) => {
        const aguardar = () => {
          if (window.FB) {
            try {
              window.FB.init({
                appId: META_APP_ID,
                cookie: true,
                xfbml: false,
                version: META_API_VERSION,
              });
            } catch (error) {
              console.error("[META/SDK] FB.init falhou:", error);
            }
            setSdkMetaPronto(true);
            resolve();
            return;
          }

          window.setTimeout(aguardar, 300);
        };

        aguardar();
      });

      return;
    }

    await new Promise((resolve, reject) => {
      window.fbAsyncInit = function fbAsyncInit() {
        try {
          if (window.FB) {
            window.FB.init({
              appId: META_APP_ID,
              cookie: true,
              xfbml: false,
              version: META_API_VERSION,
            });
            setSdkMetaPronto(true);
          }
          resolve();
        } catch (error) {
          reject(error);
        }
      };

      const script = document.createElement("script");
      script.id = "facebook-jssdk-vtp";
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      script.onerror = () => reject(new Error("Não foi possível carregar o SDK do Facebook."));
      document.body.appendChild(script);
    });
  }, []);

  const enviarConexaoMetaParaBackend = useCallback(async () => {
    if (requestSentRef.current) return;

    const code = codeRef.current;
    const { waba_id, phone_number_id } = sessionInfoRef.current;

    if (!code || !waba_id || !phone_number_id) return;

    requestSentRef.current = true;
    setConectandoWhatsApp(true);
    limparMensagensMeta();

    try {
      const token = localStorage.getItem("vaiterplay_token");

      await apiClient.post(
        "/api/meta/oauth",
        {
          code,
          waba_id,
          phone_number_id,
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );

      mostrarSucessoMeta("WhatsApp conectado com sucesso!");
    } catch (error) {
      requestSentRef.current = false;
      console.error("[META/OAUTH] Erro ao salvar conexão:", error);
      mostrarErroMeta(
        error?.response?.data?.error ||
          error?.message ||
          "Erro ao concluir a conexão com a Meta.",
      );
    } finally {
      setConectandoWhatsApp(false);
    }
  }, [limparMensagensMeta, mostrarErroMeta, mostrarSucessoMeta]);

  useEffect(() => {
    inicializarFacebookSdk().catch((error) => {
      console.error("[META/SDK] Erro ao inicializar:", error);
    });
  }, [inicializarFacebookSdk]);

  useEffect(() => {
    const handleMessage = (event) => {
      const parsed = parseEventPayload(event?.data);
      if (!parsed) return;

      if (parsed.waba_id) {
        sessionInfoRef.current.waba_id = parsed.waba_id;
      }

      if (parsed.phone_number_id) {
        sessionInfoRef.current.phone_number_id = parsed.phone_number_id;
      }

      enviarConexaoMetaParaBackend().catch((error) => {
        console.error("[META/MESSAGE] Erro ao processar retorno do Embedded Signup:", error);
      });
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [enviarConexaoMetaParaBackend]);

  const handleConectarWhatsApp = useCallback(async () => {
    limparMensagensMeta();

    if (!META_APP_ID || !META_CONFIG_ID) {
      mostrarErroMeta("Configuração da Meta ausente. Defina VITE_META_APP_ID e VITE_META_CONFIG_ID no front.");
      return;
    }

    try {
      setConectandoWhatsApp(true);

      if (!window.FB || !sdkMetaPronto) {
        await inicializarFacebookSdk();
      }

      if (!window.FB) {
        mostrarErroMeta("SDK do Facebook não ficou disponível.");
        setConectandoWhatsApp(false);
        return;
      }

      requestSentRef.current = false;
      codeRef.current = null;
      sessionInfoRef.current = {
        waba_id: null,
        phone_number_id: null,
      };

      window.FB.login(
        (response) => {
          const code = response?.authResponse?.code || response?.code || null;

          if (!code) {
            setConectandoWhatsApp(false);
            mostrarErroMeta("A Meta não retornou o code do Embedded Signup.");
            return;
          }

          codeRef.current = String(code);
          enviarConexaoMetaParaBackend().catch((error) => {
            console.error("[META/LOGIN] Erro ao enviar conexão:", error);
            setConectandoWhatsApp(false);
          });
        },
        {
          config_id: META_CONFIG_ID,
          response_type: "code",
          override_default_response_type: true,
          scope: "whatsapp_business_management,whatsapp_business_messaging",
          extras: {
            feature: "whatsapp_embedded_signup",
            sessionInfoVersion: 2,
          },
        },
      );
    } catch (error) {
      console.error("[META/LOGIN] Erro:", error);
      mostrarErroMeta("Erro ao iniciar o login da Meta.");
      setConectandoWhatsApp(false);
    }
  }, [
    enviarConexaoMetaParaBackend,
    inicializarFacebookSdk,
    limparMensagensMeta,
    mostrarErroMeta,
    sdkMetaPronto,
  ]);

  if (carregando) {
    return <LoadingSpinner mensagem="Carregando configurações..." fullPage />;
  }

  return (
    <div className="page">
      <div className="cfg-header">
        <button
          className="cfg-back-btn"
          onClick={() => navigate("/gestor/configuracoes")}
          title="Voltar para Configurações"
        >
          <IconArrowLeft size={20} />
        </button>
        <h1 className="cfg-title">Configurações do Complexo</h1>
      </div>

      {mensagemSucesso && <div className="cfg-alert cfg-alert--success">{mensagemSucesso}</div>}
      {mensagemErro && <div className="cfg-alert cfg-alert--error">{mensagemErro}</div>}
      {mensagemMetaSucesso && <div className="cfg-alert cfg-alert--success">{mensagemMetaSucesso}</div>}
      {mensagemMetaErro && <div className="cfg-alert cfg-alert--error">{mensagemMetaErro}</div>}

      <div className="cfg-form-grid">
        <div className="cfg-card">
          <h3 className="cfg-card-title">Dados do Complexo</h3>

          <div className="cfg-form-col">
            <div className="cfg-compact-field">
              <label>Nome do Complexo *</label>
              <input
                type="text"
                value={dadosComplexo.nome}
                onChange={(e) => updateComplexo("nome", e.target.value)}
                placeholder="Digite o nome do complexo"
              />
            </div>

            <div className="cfg-compact-field">
              <label>CNPJ</label>
              <input
                type="text"
                value={dadosComplexo.cnpj}
                onChange={(e) => updateComplexo("cnpj", formatarCNPJ(e.target.value))}
                placeholder="00.000.000/0000-00"
                maxLength={18}
              />
            </div>

            <div className="cfg-compact-field">
              <label>Email *</label>
              <input
                type="email"
                value={dadosComplexo.email}
                onChange={(e) => updateComplexo("email", e.target.value)}
                placeholder="contato@complexo.com.br"
              />
            </div>

            <div className="cfg-compact-field">
              <label>Telefone de Contato *</label>
              <input
                type="tel"
                value={dadosComplexo.telefone}
                onChange={(e) => updateComplexo("telefone", e.target.value)}
                placeholder="(11) 3456-7890"
              />
            </div>

            <div className="cfg-compact-field">
              <label>Descrição do Complexo</label>
              <textarea
                value={dadosComplexo.descricao}
                onChange={(e) => updateComplexo("descricao", e.target.value)}
                placeholder="Descreva seu complexo esportivo..."
                rows={3}
              />
            </div>

            <div className="cfg-compact-field">
              <label>Logo do Complexo</label>
              {dadosComplexo.logoPreview && (
                <img src={dadosComplexo.logoPreview} alt="Preview logo" className="cfg-logo-preview" />
              )}
              <input type="file" accept="image/*" onChange={handleLogoChange} style={{ fontSize: 12 }} />
              <span className="field-hint">Formatos aceitos: JPG, PNG. Dimensão: 50x50. Tamanho máximo: 5MB</span>
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: 12 }}>
            <button type="button" className="cfg-btn-brand" onClick={handleSalvarDadosComplexo} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>

        <div className="cfg-card">
          <h3 className="cfg-card-title">Endereço</h3>

          <div className="cfg-form-col">
            <div className="cfg-compact-field">
              <label>CEP *</label>
              <input
                type="text"
                value={dadosComplexo.cep}
                onChange={(e) => updateComplexo("cep", formatarCEP(e.target.value))}
                placeholder="00000-000"
                maxLength={9}
              />
            </div>

            <div className="cfg-two-col">
              <div className="cfg-compact-field">
                <label>Cidade *</label>
                <input
                  type="text"
                  value={dadosComplexo.cidade}
                  onChange={(e) => updateComplexo("cidade", e.target.value)}
                  placeholder="Nome da cidade"
                />
              </div>
              <div className="cfg-compact-field">
                <label>Estado *</label>
                <select value={dadosComplexo.estado} onChange={(e) => updateComplexo("estado", e.target.value)}>
                  <option value="">Selecione</option>
                  {ESTADOS_BR.map((uf) => (
                    <option key={uf} value={uf}>
                      {ESTADOS_NOME[uf]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cfg-compact-field">
              <label>Bairro *</label>
              <input
                type="text"
                value={dadosComplexo.bairro}
                onChange={(e) => updateComplexo("bairro", e.target.value)}
                placeholder="Nome do bairro"
              />
            </div>

            <div className="cfg-compact-field">
              <label>Rua *</label>
              <input
                type="text"
                value={dadosComplexo.endereco}
                onChange={(e) => updateComplexo("endereco", e.target.value)}
                placeholder="Rua, Avenida, etc."
              />
            </div>

            <div className="cfg-two-col">
              <div className="cfg-compact-field">
                <label>Número *</label>
                <input
                  type="text"
                  value={dadosComplexo.numero}
                  onChange={(e) => updateComplexo("numero", e.target.value)}
                  placeholder="123"
                />
              </div>
              <div className="cfg-compact-field">
                <label>Complemento</label>
                <input
                  type="text"
                  value={dadosComplexo.complemento}
                  onChange={(e) => updateComplexo("complemento", e.target.value)}
                  placeholder="Apto, Sala, etc."
                />
              </div>
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: 12 }}>
            <button type="button" className="cfg-btn-brand" onClick={handleSalvarEndereco} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>

        <div className="cfg-card">
          <h3 className="cfg-card-title">WhatsApp / Integração com Meta</h3>

          <div className="cfg-form-col">
            <div className="cfg-compact-field">
              <label>Conexão oficial do WhatsApp</label>
              <span className="field-hint" style={{ fontSize: 12 }}>
                Conecte o número oficial do seu complexo via Meta Embedded Signup.
              </span>
            </div>

            <div className="cfg-compact-field">
              <label>Status do SDK</label>
              <span className="field-hint" style={{ fontSize: 12 }}>
                {sdkMetaPronto
                  ? "SDK da Meta carregado."
                  : "SDK da Meta será carregado automaticamente ao conectar."}
              </span>
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="cfg-btn-brand"
              onClick={handleConectarWhatsApp}
              disabled={conectandoWhatsApp}
            >
              {conectandoWhatsApp ? "Conectando..." : "Conectar WhatsApp"}
            </button>
          </div>
        </div>
      </div>

      <div className="cfg-card">
        <h3 className="cfg-card-title">Dados Financeiros</h3>

        <div className="cfg-form-col">
          <div className="cfg-compact-field">
            <label>Chave PIX * (CPF, CNPJ, email ou telefone)</label>
            <input
              type="text"
              value={dadosFinanceiros.chavePix}
              onChange={(e) => setDadosFinanceiros({ ...dadosFinanceiros, chavePix: e.target.value })}
              placeholder="CPF, CNPJ, Email ou Chave Aleatória"
            />
            <span className="field-hint" style={{ fontSize: 12 }}>
              Informe a chave PIX que será usada para receber pagamentos
            </span>
          </div>

          <div className="cfg-compact-field">
            <label>Nome do Titular *</label>
            <input
              type="text"
              value={dadosFinanceiros.nomeTitular}
              onChange={(e) => setDadosFinanceiros({ ...dadosFinanceiros, nomeTitular: e.target.value })}
              placeholder="Nome completo do titular da conta"
            />
            <span className="field-hint" style={{ fontSize: 12 }}>
              Nome completo como está cadastrado na conta bancária
            </span>
          </div>
        </div>

        <div className="form-actions" style={{ marginTop: 12 }}>
          <button type="button" className="cfg-btn-brand" onClick={handleSalvarDadosFinanceiros} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default GestorConfiguracoesPage;
