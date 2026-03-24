import React from 'react';
import { AlertCircle, Calendar, DollarSign, MessageSquare } from 'lucide-react';
import { Button } from '../ui/button';

const Problem = () => {
  const problems = [
    {
      icon: MessageSquare,
      title: 'O cliente chama e ninguém responde na hora',
      color: '#ff8219'
    },
    {
      icon: Calendar,
      title: 'Dois horários marcados pro mesmo horário',
      color: '#37648c'
    },
    {
      icon: DollarSign,
      title: 'Pagamento pendente vira dor de cabeça',
      color: '#f5c800'
    },
    {
      icon: AlertCircle,
      title: 'Equipe perde tempo repetindo as mesmas informações',
      color: '#ff8219'
    }
  ];

  return (
    <section id="desafios" className="py-20 bg-white">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto text-center mb-16">
          <h2 className="text-4xl lg:text-5xl font-bold text-gray-900 mb-6">
            Se você já teve mensagens acumuladas,{' '}
            <span className="text-[#ff8219]">você já perdeu reserva</span>.
          </h2>
          <p className="text-xl text-gray-600 leading-relaxed">
            Se você já lidou com mensagens acumuladas, erros de horário, dificuldade para controlar pagamentos ou tempo perdido respondendo sempre as mesmas perguntas, sabe como isso impacta a ocupação e o profissionalismo do seu espaço. Normalmente o problema não é "falta de organização" — é a falta de uma ferramenta pensada especificamente para quadras esportivas.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6 max-w-5xl mx-auto">
          {problems.map((problem, index) => {
            const Icon = problem.icon;
            return (
              <div 
                key={index}
                className="group relative bg-gradient-to-br from-gray-50 to-white p-8 rounded-2xl border-2 border-gray-100 hover:border-gray-200 transition-all duration-300 hover:shadow-xl hover:-translate-y-1"
              >
                <div className="flex items-center space-x-4">
                  <div 
                    className="flex-shrink-0 p-3 rounded-xl transition-transform duration-300 group-hover:scale-110"
                    style={{ backgroundColor: `${problem.color}15` }}
                  >
                    <Icon className="w-7 h-7" style={{ color: problem.color }} />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold text-gray-900 leading-snug">
                      {problem.title}
                    </h3>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* CTA Button */}
        <div className="text-center mt-12">
          <Button 
            size="lg"
            className="bg-[#ff8219] hover:bg-[#e67415] text-white font-semibold px-4 sm:px-10 py-4 sm:py-6 text-base sm:text-lg rounded-xl transition-all duration-300 hover:scale-105 hover:shadow-xl w-full sm:w-auto"
            onClick={() => document.getElementById('contato')?.scrollIntoView({ behavior: 'smooth' })}
          >
            Quero uma solução para isso
          </Button>
          <p className="mt-4 text-sm text-gray-500">
            Veja como o VaiTerPlay resolve esses problemas
          </p>
        </div>
      </div>
    </section>
  );
};

export default Problem;
