import React from 'react';
import { MessageCircle, LayoutDashboard, Zap } from 'lucide-react';
import { Button } from '../ui/button';
import celularImage from '../../assets/CELULAR (2).png';
import painelImage from '../../assets/Design sem nome (6).png';

const HowItWorks = () => {
  const steps = [
    {
      number: '01',
      icon: MessageCircle,
      title: 'WhatsApp da quadra',
      description: 'O cliente agenda direto com o WhatsApp da sua quadra, sem baixar nada.',
      image: celularImage,
      color: '#f5c800'
    },
    {
      number: '02',
      icon: LayoutDashboard,
      title: 'Painel de gestão',
      description: 'Você controla tudo em um painel: agenda por quadra, dados do cliente, histórico e status de pagamento.',
      image: painelImage,
      color: '#37648c'
    },
    {
      number: '03',
      icon: Zap,
      title: 'Automação de atendimento',
      description: 'O VaiTerPlay automatiza respostas rápidas e organiza o atendimento para sua equipe ganhar tempo e consistência.',
      image: 'https://images.unsplash.com/photo-1631490238089-dd6f432133be',
      color: '#ff8219'
    }
  ];

  return (
    <section id="como-funciona" className="py-20 bg-gradient-to-br from-gray-50 via-blue-50/20 to-orange-50/20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl lg:text-5xl font-bold text-gray-900 mb-6">
            Um fluxo simples:{' '}
            <span className="text-[#f5c800]">WhatsApp</span> →{' '}
            <span className="text-[#37648c]">Sistema</span> →{' '}
            <span className="text-[#ff8219]">Operação redonda</span>
          </h2>
        </div>

        <div className="space-y-24 max-w-6xl mx-auto">
          {steps.map((step, index) => {
            const Icon = step.icon;
            const isEven = index % 2 === 0;
            
            return (
              <div 
                key={index}
                className={`grid lg:grid-cols-2 gap-12 items-center ${isEven ? '' : 'lg:grid-flow-dense'}`}
              >
                {/* Content */}
                <div className={`space-y-6 ${isEven ? '' : 'lg:col-start-2'}`}>
                  <div className="inline-block">
                    <span 
                      className="text-7xl font-bold opacity-20"
                      style={{ color: step.color }}
                    >
                      {step.number}
                    </span>
                  </div>
                  
                  <div className="flex items-center space-x-4">
                    <div 
                      className="p-4 rounded-2xl"
                      style={{ backgroundColor: `${step.color}15` }}
                    >
                      <Icon className="w-8 h-8" style={{ color: step.color }} />
                    </div>
                    <h3 className="text-3xl font-bold text-gray-900">
                      {step.title}
                    </h3>
                  </div>

                  <p className="text-xl text-gray-600 leading-relaxed">
                    {step.description}
                  </p>
                </div>

                {/* Image */}
                <div className={`${isEven ? '' : 'lg:col-start-1 lg:row-start-1'}`}>
                  <div className="relative rounded-2xl overflow-hidden shadow-2xl group">
                    <img 
                      src={step.image}
                      alt={`${step.title} - ${step.description} - VaiTerPlay sistema de agendamento`}
                      loading="lazy"
                      className="w-full h-[400px] object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* CTA Section */}
        <div className="text-center mt-16 max-w-2xl mx-auto">
          <p className="text-xl text-gray-700 mb-6">
            Pronto para simplificar a gestão da sua quadra?
          </p>
          <Button 
            size="lg"
            className="bg-[#ff8219] hover:bg-[#e67415] text-white font-semibold px-4 sm:px-10 py-4 sm:py-6 text-base sm:text-lg rounded-xl transition-all duration-300 hover:scale-105 hover:shadow-xl w-full sm:w-auto"
            onClick={() => document.getElementById('contato')?.scrollIntoView({ behavior: 'smooth' })}
          >
            Solicitar demonstração gratuita
          </Button>
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;
