import React from "react";
import logo from "../../assets/logo-VTP-branco.png";
import {
  MailIcon,
  InstagramIcon,
  FacebookIcon,
  LinkedinIcon,
  YoutubeIcon,
} from "../icons/FooterIcons";
import { scrollToSectionById } from "../../utils/scroll";
import { LANDING_SECTION_IDS } from "../../utils/landingSectionIds";
import styles from "./Footer.module.css";

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.grid}>
          <div className={styles.brandColumn}>
            <img
              src={logo}
              alt="VaiTerPlay - Sistema de agendamento de quadras"
              className={styles.logo}
            />
            <p className={styles.tagline}>
              O VaiTerPlay é o jeito mais simples de gerenciar reservas da sua
              quadra: automatiza agendamentos, organiza sua operação e melhora o
              atendimento direto pelo WhatsApp, tudo em um único sistema.
            </p>
          </div>

          <div className={styles.navColumn}>
            <h3 className={styles.sectionTitle}>Links Rápidos</h3>
            <ul className={styles.linkList}>
              <li>
                <button
                  type="button"
                  onClick={() =>
                    scrollToSectionById(LANDING_SECTION_IDS.desafios)
                  }
                  className={styles.navButton}
                >
                  Desafios
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() =>
                    scrollToSectionById(LANDING_SECTION_IDS.comoFunciona)
                  }
                  className={styles.navButton}
                >
                  Como funciona
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() =>
                    scrollToSectionById(LANDING_SECTION_IDS.funcionalidades)
                  }
                  className={styles.navButton}
                >
                  Funcionalidades
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() =>
                    scrollToSectionById(LANDING_SECTION_IDS.beneficios)
                  }
                  className={styles.navButton}
                >
                  Benefícios
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSectionById(LANDING_SECTION_IDS.preco)}
                  className={styles.navButton}
                >
                  Preço
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSectionById(LANDING_SECTION_IDS.faq)}
                  className={styles.navButton}
                >
                  Dúvidas
                </button>
              </li>
            </ul>
          </div>

          <div className={styles.navColumn}>
            <h3 className={styles.sectionTitle}>Informações</h3>
            <ul className={styles.linkList}>
              <li>
                <a href="#" className={styles.footerLink}>
                  Sobre nós
                </a>
              </li>
              <li>
                <a href="#" className={styles.footerLink}>
                  Política de privacidade
                </a>
              </li>
              <li>
                <a href="#" className={styles.footerLink}>
                  Termos de uso
                </a>
              </li>
            </ul>
          </div>

          <div className={styles.contactColumn}>
            <h3 className={styles.sectionTitle}>Contato</h3>
            <div className={styles.contactBlock}>
              <a
                href="https://wa.me/5551991841353"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.contactRow}
              >
                <svg
                  className={styles.iconSm}
                  fill="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                </svg>
                <span>(51) 99184-1353</span>
              </a>
              <a
                href="mailto:contato@vaiterplay.com"
                className={styles.contactRow}
              >
                <MailIcon className={styles.iconSm} />
                <span>contato@vaiterplay.com</span>
              </a>
            </div>
            <div className={styles.socialSection}>
              <h3 className={styles.sectionTitle}>Redes Sociais</h3>
              <div className={styles.socialRow}>
                <a
                  href="https://www.instagram.com/vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.socialButton}
                  aria-label="Instagram"
                >
                  <InstagramIcon className={styles.iconMd} />
                </a>
                <a
                  href="https://www.facebook.com/vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.socialButton}
                  aria-label="Facebook"
                >
                  <FacebookIcon className={styles.iconMd} />
                </a>
                <a
                  href="https://www.linkedin.com/company/vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.socialButton}
                  aria-label="LinkedIn"
                >
                  <LinkedinIcon className={styles.iconMd} />
                </a>
                <a
                  href="https://www.youtube.com/@vaiterplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.socialButton}
                  aria-label="YouTube"
                >
                  <YoutubeIcon className={styles.iconMd} />
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.bottomBar}>
          <div className={styles.bottomInner}>
            <p className={styles.copyright}>
              © {currentYear} VaiTerPlay - CNPJ: 36.426.741/0001-86. Todos os
              direitos reservados.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
