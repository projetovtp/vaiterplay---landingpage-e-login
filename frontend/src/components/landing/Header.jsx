import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, X, LogIn } from 'lucide-react';
import { Button } from '../ui/button';
import logo from '../../assets/Logos PNG - Vai Ter Play_Logotipo-03 (4).png';

const Header = () => {
  const navigate = useNavigate();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('');

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      setIsScrolled(scrollY > 20);
      
      // Detect active section
      const sections = ['desafios', 'como-funciona', 'funcionalidades', 'beneficios', 'preco', 'faq', 'contato'];
      const scrollPosition = scrollY + 100;
      
      for (let i = sections.length - 1; i >= 0; i--) {
        const section = document.getElementById(sections[i]);
        if (section && section.offsetTop <= scrollPosition) {
          setActiveSection(sections[i]);
          break;
        }
      }
      
      // If at top, clear active section
      if (scrollY < 100) {
        setActiveSection('');
      }
    };
    window.addEventListener('scroll', handleScroll);
    handleScroll(); // Check on mount
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToSection = (sectionId) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
    setIsMobileMenuOpen(false);
  };

  const navLinks = [
    { label: 'Desafios', id: 'desafios' },
    { label: 'Como funciona', id: 'como-funciona' },
    { label: 'Funcionalidades', id: 'funcionalidades' },
    { label: 'Benefícios', id: 'beneficios' },
    { label: 'Preço', id: 'preco' },
    { label: 'Dúvidas', id: 'faq' },
    { label: 'Contato', id: 'contato' }
  ];

  return (
    <header 
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        isScrolled ? 'bg-white/95 backdrop-blur-md shadow-lg' : 'bg-white/90 backdrop-blur-sm'
      }`}
    >
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Logo */}
          <div className="flex-shrink-0 cursor-pointer" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <img 
              src={logo}
              alt="VaiTerPlay - Sistema de agendamento de quadras"
              className="h-20 w-auto"
            />
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center space-x-6">
            {navLinks.map((link) => {
              const isActive = activeSection === link.id;
              
              return (
                <button
                  key={link.id}
                  onClick={() => scrollToSection(link.id)}
                  className={`relative font-medium transition-all duration-200 text-sm whitespace-nowrap px-3 py-2 rounded-lg ${
                    isActive
                      ? 'text-[#ff8219] font-semibold'
                      : 'text-gray-700 hover:text-[#ff8219] hover:bg-[#ff8219]/5'
                  }`}
                >
                  {link.label}
                  {isActive && (
                    <span className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-1 h-1 bg-[#ff8219] rounded-full"></span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* CTA Buttons - Desktop */}
          <div className="hidden lg:flex items-center space-x-3">
            <Button 
              variant="outline"
              className="border-2 border-gray-300 text-gray-700 hover:border-[#37648c] hover:text-[#37648c] hover:bg-[#37648c]/5 font-medium px-5 py-2 rounded-lg transition-all duration-300"
              onClick={() => navigate('/login')}
            >
              <LogIn className="w-4 h-4 mr-2" />
              Entrar
            </Button>
            <Button 
              className="bg-[#ff8219] hover:bg-[#e67415] text-white font-semibold px-6 py-2 rounded-lg transition-all duration-300 hover:scale-105 hover:shadow-lg"
              onClick={() => window.open('https://wa.me/5511999999999', '_blank')}
            >
              Falar no WhatsApp
            </Button>
          </div>

          {/* Mobile menu button */}
          <button
            className="lg:hidden p-2 rounded-lg hover:bg-gray-100 transition-colors"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          >
            {isMobileMenuOpen ? (
              <X className="h-6 w-6 text-gray-700" />
            ) : (
              <Menu className="h-6 w-6 text-gray-700" />
            )}
          </button>
        </div>

        {/* Mobile Navigation */}
        {isMobileMenuOpen && (
          <div className="lg:hidden pb-6 animate-in slide-in-from-top duration-300">
            <nav className="flex flex-col space-y-2">
              {navLinks.map((link) => {
                const isActive = activeSection === link.id;
                
                return (
                  <button
                    key={link.id}
                    onClick={() => scrollToSection(link.id)}
                    className={`text-left font-medium transition-all duration-200 px-4 py-2 rounded-lg ${
                      isActive
                        ? 'text-[#ff8219] font-semibold bg-[#ff8219]/10'
                        : 'text-gray-700 hover:text-[#ff8219] hover:bg-gray-50'
                    }`}
                  >
                    {link.label}
                  </button>
                );
              })}
              <div className="pt-2 space-y-3">
                <Button 
                  variant="outline"
                  className="w-full border-2 border-gray-300 text-gray-700 hover:border-[#37648c] hover:text-[#37648c] font-medium"
                  onClick={() => {
                    navigate('/login');
                    setIsMobileMenuOpen(false);
                  }}
                >
                  <LogIn className="w-4 h-4 mr-2" />
                  Entrar
                </Button>
                <Button 
                  className="bg-[#ff8219] hover:bg-[#e67415] text-white font-semibold w-full"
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
