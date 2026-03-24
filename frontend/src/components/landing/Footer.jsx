import React from "react";
import logo from "../../assets/logo-VTP-branco.png";

const MailIcon = ({ className = "w-4 h-4" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 4h16v16H4z" />
    <path d="m4 7 8 6 8-6" />
  </svg>
);

const InstagramIcon = ({ className = "w-5 h-5" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5Zm8.95 1.35a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8A3.2 3.2 0 1 0 12 15.2 3.2 3.2 0 0 0 12 8.8Z" />
  </svg>
);

const FacebookIcon = ({ className = "w-5 h-5" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M22 12.07C22 6.477 17.523 2 12 2S2 6.477 2 12.07c0 5.017 3.657 9.178 8.438 9.93v-7.03H7.898v-2.9h2.54V9.845c0-2.52 1.492-3.913 3.777-3.913 1.094 0 2.238.196 2.238.196v2.475H15.19c-1.243 0-1.63.775-1.63 1.57v1.897h2.773l-.443 2.9H13.56V22c4.781-.752 8.438-4.913 8.438-9.93Z" />
  </svg>
);

const LinkedinIcon = ({ className = "w-5 h-5" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M6.94 8.5H3.56V20h3.38V8.5ZM5.25 3A2.25 2.25 0 1 0 5.3 7.5 2.25 2.25 0 0 0 5.25 3ZM20.44 12.62c0-3.04-1.62-4.45-3.79-4.45-1.75 0-2.53.96-2.97 1.64V8.5h-3.37c.04.87 0 11.5 0 11.5h3.37v-6.42c0-.34.02-.68.12-.93.27-.68.89-1.39 1.94-1.39 1.37 0 1.92 1.05 1.92 2.58V20H21s.04-5.9.04-7.38Z" />
  </svg>
);

const YoutubeIcon = ({ className = "w-5 h-5" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M23.5 6.2a3.01 3.01 0 0 0-2.12-2.13C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.38.57A3.01 3.01 0 0 0 .5 6.2 31.2 31.2 0 0 0 0 12a31.2 31.2 0 0 0 .5 5.8 3.01 3.01 0 0 0 2.12 2.13C4.5 20.5 12 20.5 12 20.5s7.5 0 9.38-.57a3.01 3.01 0 0 0 2.12-2.13A31.2 31.2 0 0 0 24 12a31.2 31.2 0 0 0-.5-5.8ZM9.75 15.5v-7l6 3.5-6 3.5Z" />
  </svg>
);

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-gray-900 text-gray-300 py-12">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 mb-8">
          <div className="space-y-4">
            <img
              src={logo}
              alt="VaiTerPlay - Sistema de agendamento de quadras"
              className="h-24 w-auto"
            />
            <p className="text-sm leading-relaxed text-gray-400">
              O VaiTerPlay é o jeito mais simples de gerenciar reservas da sua quadra:
              automatiza agendamentos, organiza sua operação e melhora o atendimento
              direto pelo WhatsApp, tudo em um único sistema.
            </p>
          </div>

          <div>
            <h3 className="font-semibold text-white mb-4">Links Rápidos</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <button
                  onClick={() =>
                    document.getElementById("desafios")?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="hover:text-[#ff8219] transition-colors"
                >
                  Desafios
                </button>
              </li>
              <li>
                <button
                  onClick={() =>
                    document.getElementById("como-funciona")?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="hover:text-[#ff8219] transition-colors"
                >
                  Como funciona
                </button>
              </li>
              <li>
                <button
                  onClick={() =>
                    document.getElementById("funcionalidades")?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="hover:text-[#ff8219] transition-colors"
                >
                  Funcionalidades
                </button>
              </li>
              <li>
                <button
                  onClick={() =>
                    document.getElementById("beneficios")?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="hover:text-[#ff8219] transition-colors"
                >
                  Benefícios
                </button>
              </li>
              <li>
                <button
                  onClick={() =>
                    document.getElementById("preco")?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="hover:text-[#ff8219] transition-colors"
                >
                  Preço
                </button>
              </li>
              <li>
                <button
                  onClick={() =>
                    document.getElementById("faq")?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="hover:text-[#ff8219] transition-colors"
                >
                  Dúvidas
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-semibold text-white mb-4">Informações</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <a href="#" className="hover:text-[#ff8219] transition-colors">
                  Sobre nós
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-[#ff8219] transition-colors">
                  Política de privacidade
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-[#ff8219] transition-colors">
                  Termos de uso
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-semibold text-white mb-4">Contato</h3>
            <div className="space-y-3 mb-6">
              <a
                href="https://wa.me/5551991841353"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center space-x-2 text-sm hover:text-[#ff8219] transition-colors"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                </svg>
                <span>(51) 99184-1353</span>
              </a>

              <a
                href="mailto:contato@vaiterplay.com"
                className="flex items-center space-x-2 text-sm hover:text-[#ff8219] transition-colors"
              >
                <MailIcon className="w-4 h-4" />
                <span>contato@vaiterplay.com</span>
              </a>
            </div>

            <div>
              <h3 className="font-semibold text-white mb-4">Redes Sociais</h3>
              <div className="flex space-x-4">
                <a
                  href="https://www.instagram.com/vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/10 hover:bg-[#ff8219] transition-all duration-300 hover:scale-110"
                  aria-label="Instagram"
                >
                  <InstagramIcon className="w-5 h-5" />
                </a>

                <a
                  href="https://www.facebook.com/vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/10 hover:bg-[#ff8219] transition-all duration-300 hover:scale-110"
                  aria-label="Facebook"
                >
                  <FacebookIcon className="w-5 h-5" />
                </a>

                <a
                  href="https://www.linkedin.com/company/vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/10 hover:bg-[#ff8219] transition-all duration-300 hover:scale-110"
                  aria-label="LinkedIn"
                >
                  <LinkedinIcon className="w-5 h-5" />
                </a>

                <a
                  href="https://www.youtube.com/@vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/10 hover:bg-[#ff8219] transition-all duration-300 hover:scale-110"
                  aria-label="YouTube"
                >
                  <YoutubeIcon className="w-5 h-5" />
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-800 pt-8 mt-8">
          <div className="flex flex-col md:flex-row justify-between items-center space-y-4 md:space-y-0">
            <p className="text-sm">
              © {currentYear} VaiTerPlay - CNPJ: 36.426.741/0001-86. Todos os direitos reservados.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;