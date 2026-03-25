import { Menu, X, LogIn } from 'lucide-react';
import { Button } from '../ui/button';
import logo from '../../assets/Logos PNG - Vai Ter Play_Logotipo-03 (4).png';
import { cn } from '../../lib/utils';
import styles from './Header.module.css';
import { LANDING_NAV_LINKS } from "../../utils/landingSectionIds";
import { useLandingHeader } from "../../hooks/useLandingHeader";

const Header = () => {
  const {
    isScrolled,
    activeSection,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    scrollToSection,
    goToLogin,
    toggleMobileMenu,
  } = useLandingHeader();
  
  return (
    <header className={cn(styles.root, isScrolled && styles.rootScrolled)}>
      <div className={styles.inner}>
        <div className={styles.bar}>
          <div
            className={styles.logoWrap}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
          >
            <img
              src={logo}
              alt="VaiTerPlay - Sistema de agendamento de quadras"
              className={styles.logo}
            />
          </div>
  
          <nav className={styles.navDesktop} aria-label="Seções principais">
            {LANDING_NAV_LINKS.map((link) => {
              const isActive = activeSection === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollToSection(link.id)}
                  className={cn(styles.navLink, isActive && styles.navLinkActive)}
                >
                  {link.label}
                  {isActive && <span className={styles.navDot} aria-hidden />}
                </button>
              );
            })}
          </nav>
  
          <div className={styles.ctasDesktop}>
            <Button
              variant="outline"
              className={styles.btnOutline}
              onClick={goToLogin}
            >
              <LogIn className={styles.btnIcon} />
              Entrar
            </Button>
            <Button
              className={styles.btnPrimary}
              onClick={() => window.open('https://wa.me/5511999999999', '_blank')}
            >
              Falar no WhatsApp
            </Button>
          </div>
  
          <button
            type="button"
            className={styles.menuToggle}
            onClick={toggleMobileMenu}
            aria-expanded={isMobileMenuOpen}
            aria-label={isMobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
          >
            {isMobileMenuOpen ? (
              <X className={styles.menuIcon} />
            ) : (
              <Menu className={styles.menuIcon} />
            )}
          </button>
        </div>
  
        {isMobileMenuOpen && (
          <div
          className={styles.mobilePanel}
          >
            <nav className={styles.mobileNav} aria-label="Seções principais (mobile)">
              {LANDING_NAV_LINKS.map((link) => {
                const isActive = activeSection === link.id;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => scrollToSection(link.id)}
                    className={cn(
                      styles.mobileNavLink,
                      isActive && styles.mobileNavLinkActive
                    )}
                  >
                    {link.label}
                  </button>
                );
              })}
              <div className={styles.mobileCtas}>
                <Button
                  variant="outline"
                  className={styles.btnOutlineFull}
                  onClick={goToLogin}
                >
                  <LogIn className={styles.btnIcon} />
                  Entrar
                </Button>
                <Button
                  className={styles.btnPrimaryFull}
                  onClick={() => {
                    window.open('https://wa.me/5511999999999', '_blank');
                    setIsMobileMenuOpen(false);
                  }}
                >
                  Falar no WhatsApp
                </Button>
              </div>
            </nav>
          </div>
        )}
      </div>
    </header>
  );
};

export default Header;
