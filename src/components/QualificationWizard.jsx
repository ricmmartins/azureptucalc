import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';

const QUESTIONS = [
  {
    key: 'familiarity',
    title: 'How familiar are you with Azure OpenAI pricing?',
    hint: 'This helps us tailor the experience and explanations to your level.',
    options: [
      { value: 'new', title: "I'm new to this", description: "Just started using Azure OpenAI or haven't looked into pricing options" },
      { value: 'heard', title: "I've heard of PTU", description: 'Know it exists but not sure if it applies to me' },
      { value: 'using', title: 'Already using PAYGO', description: "Currently paying per token and wondering if there's a better option" },
      { value: 'expert', title: 'I know the options', description: 'Familiar with PTU/PAYGO, just need to calculate the right size' },
    ],
  },
  {
    key: 'spending',
    title: "What's your approximate monthly Azure OpenAI spend?",
    hint: 'This is the single biggest factor in determining your best pricing model. An estimate is fine.',
    options: [
      { value: 'under1k', title: 'Less than $1,000/month', description: 'Low volume or just getting started' },
      { value: '1k-5k', title: '$1,000 – $5,000/month', description: 'Growing workload with moderate usage' },
      { value: '5k-20k', title: '$5,000 – $20,000/month', description: 'Significant production workload' },
      { value: 'over20k', title: 'More than $20,000/month', description: 'High-volume production deployment' },
      { value: 'unknown', title: "I'm not sure", description: "Haven't checked or planning a new workload" },
    ],
    note: 'Check your Azure Cost Management portal and filter by "Cognitive Services" or "Azure OpenAI" to see your actual monthly spend.',
  },
  {
    key: 'usagePattern',
    title: 'What does your usage look like over a typical week?',
    hint: 'Usage patterns determine whether reserved capacity (PTU) will be well utilized.',
    options: [
      { value: 'consistent', title: 'Steady and consistent', description: 'Similar load 24/7: background processing, batch jobs, always-on chatbot', bars: [6, 7, 7, 8, 7, 7, 8, 7, 7, 8, 7, 7] },
      { value: 'business-hours', title: 'Business hours peaks', description: 'Higher during work hours, quiet at night/weekends', bars: [1, 1, 2, 5, 8, 10, 10, 9, 8, 4, 2, 1] },
      { value: 'spiky', title: 'Unpredictable spikes', description: 'Quiet most of the time with sudden bursts (marketing events, viral moments)', bars: [1, 1, 10, 1, 1, 1, 1, 8, 2, 1, 1, 1] },
      { value: 'growing', title: 'Growing rapidly', description: 'Usage is increasing week over week, still figuring out steady state', bars: [1, 1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    ],
  },
  {
    key: 'priorities',
    title: 'What matters most to you?',
    hint: 'Different pricing models optimize for different goals. Pick all that apply.',
    multiple: true,
    options: [
      { value: 'cost', title: 'Lowest cost', description: 'Minimize monthly spend above all else' },
      { value: 'latency', title: 'Low latency', description: 'Fast response times for user-facing applications' },
      { value: 'throughput', title: 'Guaranteed throughput', description: 'Never get rate-limited (HTTP 429), even under load' },
      { value: 'simplicity', title: 'Keep it simple', description: "Don't want to manage reservations or capacity planning" },
    ],
  },
];
const RESULT_STEP = QUESTIONS.length + 1;

const QualificationWizard = ({ onComplete, onSkip }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState({
    familiarity: null,       // 'new' | 'heard' | 'using' | 'expert'
    spending: null,          // 'under1k' | '1k-5k' | '5k-20k' | 'over20k' | 'unknown'
    usagePattern: null,      // 'consistent' | 'business-hours' | 'spiky' | 'growing'
    priorities: [],          // ['cost', 'latency', 'throughput', 'simplicity']
  });

  const headingRef = useRef(null);

  // Each step replaces the last one, so move the reader to the new title
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [currentStep]);

  const setAnswer = (key, value) => {
    setAnswers(prev => ({ ...prev, [key]: value }));
  };

  const nextStep = () => setCurrentStep(prev => Math.min(prev + 1, RESULT_STEP));
  const prevStep = () => setCurrentStep(prev => Math.max(prev - 1, 0));

  const togglePriority = (priority) => {
    setAnswers(prev => {
      const current = prev.priorities;
      if (current.includes(priority)) {
        return { ...prev, priorities: current.filter(p => p !== priority) };
      }
      return { ...prev, priorities: [...current, priority] };
    });
  };

  // Determine recommendation based on answers
  const getRecommendation = () => {
    const { spending, usagePattern } = answers;
    
    // Low spend → PAYGO is almost always better
    if (spending === 'under1k') {
      return {
        type: 'paygo',
        confidence: 'high',
        title: 'Stay with Pay-As-You-Go (PAYGO)',
        summary: 'Your current spending level doesn\'t justify reserved capacity. PAYGO gives you flexibility without commitment.',
        reasoning: [
          'PTU minimum entry is 15 units (Global deployment), costing ~$3,900/month with a monthly reservation',
          'At your spending level, PAYGO is significantly more cost-effective',
          'You maintain full flexibility to scale up or down',
        ],
        showCalculator: false,
      };
    }

    // Medium-low spend → probably PAYGO, maybe worth checking
    if (spending === '1k-5k') {
      return {
        type: 'paygo-check',
        confidence: 'medium',
        title: 'Likely stay with PAYGO, but worth checking',
        summary: 'At this spending level, PAYGO is usually more cost-effective. However, if your usage is very consistent, PTU reservations might offer some savings.',
        reasoning: [
          'PTU minimum (15 units, Global) monthly reservation starts at ~$3,900/month',
          'You\'d need very consistent, high-utilization workloads to break even',
          'Priority Processing might be a better middle-ground for latency needs',
        ],
        showCalculator: true,
      };
    }

    // Medium-high spend → PTU likely makes sense
    if (spending === '5k-20k') {
      const isConsistent = usagePattern === 'consistent' || usagePattern === 'business-hours';
      if (isConsistent) {
        return {
          type: 'ptu-recommended',
          confidence: 'high',
          title: 'PTU reservations are a strong candidate',
          summary: 'Your spending level and consistent usage pattern make PTU reservations worth comparing against PAYGO.',
          reasoning: [
            'Consistent usage means high PTU utilization (key to ROI)',
            'Reservations cost less than hourly PTU: about 64% less monthly and 70% less for 1 year (Global)',
            'Let\'s calculate your exact savings with the full calculator',
          ],
          showCalculator: true,
        };
      }
      return {
        type: 'spillover',
        confidence: 'medium',
        title: 'Consider a Spillover (hybrid) strategy',
        summary: 'Your spending justifies PTU, but spiky usage means you shouldn\'t reserve for peak capacity. A spillover approach (PTU for base + PAYGO for bursts) is ideal.',
        reasoning: [
          'Reserve PTUs for your average/baseline usage',
          'Let traffic spikes overflow to PAYGO automatically',
          'This avoids paying for idle PTU capacity during low periods',
        ],
        showCalculator: true,
      };
    }

    // High spend → definitely should use PTU
    if (spending === 'over20k') {
      return {
        type: 'ptu-strong',
        confidence: 'high',
        title: 'PTU reservations are worth modeling at your volume',
        summary: 'At this spending level a 1-year PTU reservation often competes with PAYGO. The result depends on your model, output share and utilization, so size it here first.',
        reasoning: [
          'PTU has a fixed cost, so high and steady volume is where it pays off',
          '1-year reservations have the lowest PTU rate (about 70% below hourly PTU on Global)',
          'Low utilization can still make PAYGO cheaper at this scale',
          'Consider splitting across models if you use multiple',
        ],
        showCalculator: true,
      };
    }

    // Unknown spend → help them figure it out
    return {
      type: 'explore',
      confidence: 'low',
      title: 'Let\'s explore your options together',
      summary: 'No worries! The calculator can help you model different scenarios. You can input estimated usage and see what each pricing model would cost.',
      reasoning: [
        'Check your Azure portal for current Azure OpenAI charges',
        'Or estimate based on your application\'s daily API calls',
        'The calculator supports both precise data (KQL) and rough estimates',
      ],
      showCalculator: true,
    };
  };

  const question = QUESTIONS[currentStep - 1];

  return (
    <div className="wrap py-9">
      <div className="max-w-[760px]">
        {currentStep === 0 && <WelcomeStep headingRef={headingRef} onNext={nextStep} onSkip={onSkip} />}
        {question && (
          <QuestionStep
            key={question.key}
            headingRef={headingRef}
            question={question}
            step={currentStep}
            answer={answers[question.key]}
            onAnswer={(value) => (question.multiple ? togglePriority(value) : setAnswer(question.key, value))}
            onNext={nextStep}
            onPrev={prevStep}
          />
        )}
        {currentStep === RESULT_STEP && (
          <ResultStep headingRef={headingRef} recommendation={getRecommendation()} answers={answers} onComplete={onComplete} onBack={prevStep} />
        )}
      </div>
    </div>
  );
};

const Title = ({ headingRef, children }) => (
  <h1 ref={headingRef} tabIndex={-1} className="text-balance text-3xl font-bold leading-[1.1] tracking-tight !outline-none sm:text-[40px]">
    {children}
  </h1>
);

const WelcomeStep = ({ headingRef, onNext, onSkip }) => (
  <>
    <Title headingRef={headingRef}>Do I need PTU?</Title>
    <p className="mt-2 text-lg text-muted-foreground">
      Azure OpenAI offers different pricing models, and choosing the right one can change your monthly bill significantly.
      Answer four quick questions about your usage and get a recommendation in under 60 seconds.
    </p>
    <ol className="rows mt-7 border-b">
      {['Your Azure OpenAI experience', 'Your current spending', 'Your usage pattern', 'What matters most'].map((topic, index) => (
        <li key={topic} className="!justify-start">
          <span aria-hidden="true" className="w-5 font-semibold tabular-nums text-primary">{index + 1}</span>
          <span className="!text-left !font-normal">{topic}</span>
        </li>
      ))}
    </ol>
    <div className="mt-7 flex flex-wrap gap-3">
      <Button onClick={onNext}>Let's Find Out <ArrowRight aria-hidden="true" /></Button>
      <Button onClick={onSkip} variant="outline" className="h-auto min-h-11 whitespace-normal">I already know about PTU, skip to calculator</Button>
    </div>
  </>
);

const Bars = ({ values, selected }) => (
  <span aria-hidden="true" className="hidden h-9 shrink-0 items-end gap-[3px] sm:flex">
    {values.map((value, index) => (
      <span key={index} className={cn('w-[5px] rounded-[1px]', selected ? 'bg-primary' : 'bg-[hsl(var(--bar))]')} style={{ height: `${value * 10}%` }} />
    ))}
  </span>
);

const QuestionStep = ({ headingRef, question, step, answer, onAnswer, onNext, onPrev }) => {
  const isSelected = (value) => (question.multiple ? answer.includes(value) : answer === value);
  const last = step === QUESTIONS.length;
  return (
    <>
      <p className="text-[15px] font-semibold text-muted-foreground">Step {step} of {QUESTIONS.length}</p>
      <div aria-hidden="true" className="mb-6 mt-2 flex gap-1.5">
        {QUESTIONS.map(({ key }, index) => (
          <span key={key} className={cn('h-1.5 flex-1 rounded-[3px]', index < step ? 'bg-primary' : 'bg-border')} />
        ))}
      </div>
      <Title headingRef={headingRef}>{question.title}</Title>
      <p className="mt-2 text-lg text-muted-foreground">{question.hint}</p>

      <div role="group" aria-label={question.title} className="mt-6 grid gap-2">
        {question.options.map((option) => {
          const selected = isSelected(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onAnswer(option.value)}
              className={cn(
                'flex w-full items-center gap-4 rounded-lg border px-4 py-3 text-left transition-colors',
                selected ? 'border-primary bg-blue-50 shadow-[inset_0_0_0_1px_hsl(var(--primary))]' : 'border-input bg-field hover:bg-accent'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex h-5 w-5 shrink-0 items-center justify-center border',
                  question.multiple ? 'rounded' : 'rounded-full',
                  selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background'
                )}
              >
                {selected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-snug">{option.title}</span>
                <span className="block text-[15px] leading-snug text-muted-foreground">{option.description}</span>
              </span>
              {option.bars && <Bars values={option.bars} selected={selected} />}
            </button>
          );
        })}
      </div>
      {question.note && <p className="notice-info mt-4"><strong>Tip:</strong> {question.note}</p>}

      <div className="mt-7 flex flex-wrap gap-3">
        <Button variant="outline" onClick={onPrev}><ArrowLeft aria-hidden="true" /> Back</Button>
        <Button onClick={onNext} disabled={question.multiple ? answer.length === 0 : !answer}>
          {last ? 'See Recommendation' : 'Continue'} <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </>
  );
};

const ResultStep = ({ headingRef, recommendation, answers, onComplete, onBack }) => (
  <>
    <div className="on-panel rounded-[14px] bg-panel p-5 text-white sm:p-8">
      <p className="text-[15px] text-white/85">Our recommendation</p>
      <div className="mt-1"><Title headingRef={headingRef}>{recommendation.title}</Title></div>
      <p className="mt-3 text-[17px] text-white/85">{recommendation.summary}</p>
      <h2 className="mt-6 font-semibold">Why we recommend this:</h2>
      <ul className="mt-2 grid gap-2">
        {recommendation.reasoning.map((reason) => (
          <li key={reason} className="flex items-start gap-3 text-[15px]">
            <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--panel-mut)]" strokeWidth={3} />
            <span>{reason}</span>
          </li>
        ))}
      </ul>
      <p className="mt-6 border-t border-white/25 pt-4 text-[15px] text-white/85">
        Confidence: <strong className="capitalize text-white">{recommendation.confidence}</strong>
        {recommendation.confidence !== 'high' && '. Use the calculator for a precise answer.'}
      </p>
    </div>

    {answers.familiarity === 'new' && (
      <div className="mt-6">
        <h2 className="text-xl font-bold tracking-tight">What is PTU?</h2>
        <p className="mt-1 text-[15px]">
          <strong>PTU (Provisioned Throughput Units)</strong> is Azure's way of letting you reserve dedicated AI capacity.
          Think of it like buying a monthly pass vs. paying per ride. You get guaranteed performance and lower per-token
          costs, but you pay whether you use it or not.
        </p>
      </div>
    )}

    <div className="mt-7 flex flex-wrap gap-3">
      <Button variant="outline" onClick={onBack}><ArrowLeft aria-hidden="true" /> Back to questions</Button>
      <Button onClick={() => onComplete({ recommendation, answers })} className="h-auto min-h-11 whitespace-normal">
        {recommendation.showCalculator ? 'Open the Full Calculator' : 'Got it, take me to the calculator anyway'} <ArrowRight aria-hidden="true" />
      </Button>
    </div>
  </>
);

export default QualificationWizard;
