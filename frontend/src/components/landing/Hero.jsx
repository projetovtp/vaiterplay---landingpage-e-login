import React from 'react';
import { Button } from '../ui/button';
import { MessageCircle, Play, CheckCircle } from 'lucide-react';
import cestoBolinhaImage from '../../assets/cesto-bolinha.png';

const Hero = () => {
  const scrollToContact = () => {
    const element = document.getElementById('contato');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden bg-gradient-to-br from-gray-50 via-orange-50/30 to-yellow-50/30 pt-20">
      {/* Background Pattern */}
      <div className="absolute inset-0 opacity-[0.03]">
        <div className="absolute inset-0" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23000000' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
        }}></div>
      </div>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-20 relative z-10">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          {/* Left Content */}
          <div className="space-y-8">
            <div className="inline-block">
              <span className="inline-flex items-center px-4 py-2 rounded-full bg-[#ff8219]/10 border border-[#ff8219]/20 text-[#ff8219] font-semibold text-sm">
                <Play className="w-4 h-4 mr-2" />
                Sistema de Agendamento Inteligente
              </span>
            </div>

            <h1 className="text-5xl lg:text-6xl font-bold text-gray-900 leading-tight">
              Agende quadras pelo{' '}
              <span className="text-[#f5c800]">WhatsApp</span>,{' '}
              <span className="text-[#37648c]">Sem planilhas</span>,{' '}
              <span className="text-[#ff8219]">Sem confusão</span>
            </h1>

            <p className="text-xl text-gray-600 leading-relaxed">
              O VaiTerPlay é o jeito mais simples de gerenciar reservas da sua quadra: automatiza agendamentos, organiza sua operação e melhora o atendimento direto pelo WhatsApp, tudo em um único sistema.
            </p>

            {/* Benefits Bullets */}
            <div className="space-y-4">
              {[
                'Reservas com o número oficial da quadra no WhatsApp',
                'Painel simples para agenda, clientes e pagamentos',
                'Cliente paga online ou presencial na quadra (flexibilidade total)',
                'Respostas automáticas para não perder clientes por falta de resposta'
              ].map((benefit, index) => (
                <div key={index} className="flex items-start space-x-3">
                  <CheckCircle className="w-6 h-6 text-[#ff8219] flex-shrink-0 mt-0.5" />
                  <p className="text-gray-700 font-medium">{benefit}</p>
                </div>
              ))}
            </div>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-4 pt-4">
              <Button 
                size="lg"
                className="bg-[#ff8219] hover:bg-[#e67415] text-white font-semibold px-4 sm:px-8 py-4 sm:py-6 text-base sm:text-lg rounded-xl transition-all duration-300 hover:scale-105 hover:shadow-xl w-full sm:w-auto"
                onClick={scrollToContact}
              >
                Quero ver uma demonstração
              </Button>
              <Button 
                size="lg"
                variant="outline"
                className="border-2 border-[#37648c] text-[#37648c] hover:bg-[#37648c] hover:text-white font-semibold px-4 sm:px-8 py-4 sm:py-6 text-base sm:text-lg rounded-xl transition-all duration-300 hover:scale-105 w-full sm:w-auto"
                onClick={() => window.open('https://wa.me/5511999999999', '_blank')}
              >
                <MessageCircle className="w-5 h-5 mr-2" />
                Falar no WhatsApp
              </Button>
            </div>

            <p className="text-sm text-gray-500 pt-2">
              Sem aplicativo novo para o seu cliente. Integração simples.
            </p>
          </div>

          {/* Right Image */}
          <div className="relative">
            <div className="relative rounded-2xl overflow-hidden shadow-2xl">
              <img 
                src={cestoBolinhaImage}
                alt="Quadra de beach tennis - VaiTerPlay sistema de agendamento"
                loading="eager"
                className="w-full h-[600px] object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent"></div>
            </div>
            
            {/* Floating Card */}
            <div className="absolute -bottom-6 -left-6 bg-white rounded-xl shadow-xl p-6 border border-gray-100">
              <div className="flex items-center space-x-4">
                <div className="bg-[#ff8219]/10 p-3 rounded-lg">
                  <MessageCircle className="w-8 h-8 text-[#ff8219]" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-gray-900">100%</p>
                  <p className="text-sm text-gray-600">Via WhatsApp</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
