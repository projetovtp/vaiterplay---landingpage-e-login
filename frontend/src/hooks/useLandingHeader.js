import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { scrollToSectionById } from "../utils/scroll";
import { LANDING_SECTION_SCROLL_ORDER } from "../utils/landingSectionIds";

const SCROLL_OFFSET = 100;
const SCROLLED_THRESHOLD = 20;

/**
 * Estado e ações do header da landing: scroll spy, menu mobile, navegação para seções e login.
 */
export function useLandingHeader() {
  const navigate = useNavigate();
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      setIsScrolled(scrollY > SCROLLED_THRESHOLD);

      const scrollPosition = scrollY + SCROLL_OFFSET;
      const sections = LANDING_SECTION_SCROLL_ORDER;

      for (let i = sections.length - 1; i >= 0; i--) {
        const id = sections[i];
        const section = document.getElementById(id);
        if (section && section.offsetTop <= scrollPosition) {
          setActiveSection(id);
          break;
        }
      }

      if (scrollY < SCROLL_OFFSET) {
        setActiveSection("");
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToSection = useCallback((sectionId) => {
    scrollToSectionById(sectionId);
    setIsMobileMenuOpen(false);
  }, []);

  const goToLogin = useCallback(() => {
    navigate("/login");
    setIsMobileMenuOpen(false);
  }, [navigate]);

  const toggleMobileMenu = useCallback(() => {
    setIsMobileMenuOpen((open) => !open);
  }, []);

  return {
    isScrolled,
    activeSection,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    scrollToSection,
    goToLogin,
    toggleMobileMenu,
  };
}