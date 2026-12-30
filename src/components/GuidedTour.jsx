import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { ChevronLeft, ChevronRight, X, Target, MapPin, BarChart3, Download, Settings, Zap, Shield } from 'lucide-react';

const findTarget = (step) => document.querySelector(step.target)
  ?? (step.fallbackTarget ? document.querySelector(step.fallbackTarget) : null);

const GuidedTour = ({ isActive, onComplete, onSkip, onPopulateSampleData, onStepChange }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [isDataPopulated, setIsDataPopulated] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  
  const [tourSteps] = useState([
    {
      id: 'model-kql',
      title: 'Step 1: Select Your Model & Get KQL',
      description: 'Pick your Azure OpenAI model here. The KQL query under Log Analytics fills in with its output weight and TPM per PTU, so you can copy it and run it as is.',
      target: '.kql-model-section',
      icon: <Zap className="h-4 w-4" />,
      highlight: 'Model selection drives the entire calculator'
    },
    {
      id: 'region-deployment',
      title: 'Step 2: Configure Your Deployment',
      description: 'Choose your Azure region and deployment type (Global, Data Zone, or Regional). A warning appears when Microsoft does not list the model there.',
      target: '.region-model-section',
      icon: <MapPin className="h-4 w-4" />,
      highlight: 'Region and deployment type affect pricing'
    },
    {
      id: 'usage-data',
      title: 'Step 3: Input Your Usage Data',
      description: 'Enter your token usage. Use the KQL results under Log Analytics, estimate under No Log Analytics, or enter monthly totals. Output tokens are weighted for you.',
      target: '.usage-inputs-section',
      icon: <Target className="h-4 w-4" />,
      highlight: 'Separate input/output TPM gives the best accuracy'
    },
    {
      id: 'cost-cards',
      title: 'Step 4: Compare Pricing Options',
      description: 'See every option ranked by monthly cost: PAYGO, PTU On-Demand, Monthly and 1-Year reservations, Spillover, and Priority Processing when available.',
      target: '.cost-cards-section',
      fallbackTarget: '.usage-inputs-section',
      icon: <BarChart3 className="h-4 w-4" />,
      highlight: 'The blue bar marks the lowest modeled cost'
    },
    {
      id: 'recommendation',
      title: 'Step 5: Review Recommendation',
      description: 'The calculator analyzes your usage pattern and recommends the most cost-effective strategy with projected savings. The chart shows the traffic level where a 1-year PTU starts to pay off.',
      target: '.recommendation-section',
      fallbackTarget: '.cost-cards-section',
      icon: <Target className="h-4 w-4" />,
      highlight: 'Personalized recommendation based on your utilization rate'
    },
    {
      id: 'optimization',
      title: 'Step 6: Optimization & Throttling Prevention',
      description: 'This page helps you prevent 429 errors and get more from your PTUs. It includes a 429 Risk Score, max_tokens concurrency optimizer, interactive leaky bucket simulation, spillover architecture comparison, retry calculator, and a Right-Size Wizard.',
      target: '.optimization-section',
      fallbackTarget: '.cost-cards-section',
      icon: <Shield className="h-4 w-4" />,
      highlight: 'Tighten max_tokens: it is the single biggest lever to avoid 429 errors'
    },
    {
      id: 'advanced',
      title: 'Step 7: Custom Pricing & Details',
      description: 'Set your negotiated enterprise rates here. Under the results, the Usage Patterns tab shows burst analysis and reservation savings, and Charts has projections.',
      target: '.custom-pricing-section',
      icon: <Settings className="h-4 w-4" />,
      highlight: 'Custom pricing for negotiated Microsoft rates'
    },
    {
      id: 'export',
      title: 'Step 8: Export, Share & Learn More',
      description: 'Download the analysis as CSV or JSON, or copy the results. The Reference page has the official rates, and the footer links to the User Guide.',
      target: '.export-section',
      fallbackTarget: '.recommendation-section',
      icon: <Download className="h-4 w-4" />,
      highlight: 'Export for executive presentations and budget planning'
    }
  ]);

  const [spotlight, setSpotlight] = useState(null);

  // Stable function to populate data and handle UI updates
  const handleDataPopulation = useCallback(async () => {
    if (!onPopulateSampleData || isDataPopulated) return;
    
    setIsUpdating(true);
    onPopulateSampleData();
    setIsDataPopulated(true);
    
    // Allow time for UI to fully update before proceeding
    return new Promise(resolve => {
      setTimeout(() => {
        setIsUpdating(false);
        resolve();
      }, 800);
    });
  }, [onPopulateSampleData, isDataPopulated]);

  useEffect(() => {
    if (!isActive) return undefined;
    const step = tourSteps[currentStep];
    let cancelled = false;
    let element = null;

    const measure = () => {
      if (!element?.isConnected) element = findTarget(step);
      const rect = element?.getBoundingClientRect();
      setSpotlight(rect ? { top: rect.top - 8, left: rect.left - 8, width: rect.width + 16, height: rect.height + 16 } : null);
    };

    const showStep = async () => {
      onStepChange?.(step.id);
      // Results-dependent steps need data, so load the sample first
      if (currentStep >= 2 && !isDataPopulated && onPopulateSampleData) {
        await handleDataPopulation();
        return; // this effect runs again once the sample is in
      }
      for (let attempt = 0; attempt < 40 && !cancelled && !document.querySelector(step.target); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (cancelled) return;
      element = findTarget(step);
      if (!element) return;
      // The step card covers the bottom of small screens, so keep the target near the top there
      const narrow = window.innerWidth <= 860;
      element.scrollIntoView({ block: narrow || element.offsetHeight > window.innerHeight * 0.8 ? 'start' : 'center' });
      measure();
    };

    showStep();
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    const timer = setInterval(measure, 300); // layout can shift while results load
    return () => {
      cancelled = true;
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      clearInterval(timer);
    };
    // onStepChange is a new function on every render of the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, isActive, tourSteps, handleDataPopulation, isDataPopulated]);

  useEffect(() => {
    if (!isActive) {
      setSpotlight(null);
      // Reset states when tour is closed
      setCurrentStep(0);
      setIsDataPopulated(false);
      setIsUpdating(false);
    }
  }, [isActive]);

  const nextStep = () => {
    if (isUpdating) return; // Prevent navigation during updates
    if (currentStep < tourSteps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      onComplete();
    }
  };

  const prevStep = () => {
    if (isUpdating) return; // Prevent navigation during updates
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  if (!isActive) return null;

  const currentTourStep = tourSteps[currentStep];

  return (
    <>
      <div className={spotlight ? 'tour-shield' : 'tour-shield bg-black/50'} />
      {spotlight && <div className="tour-spotlight" style={spotlight} />}

      {/* Tour Step Card */}
      <div className="tour-controls" role="dialog" aria-label="Quick Tour">
        <Card className="shadow-2xl">
          <CardContent>
            {/* Header */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-blue-100 text-blue-700 rounded-lg">
                  {currentTourStep.icon}
                </div>
                <div>
                  <h3 className="font-semibold">{currentTourStep.title}</h3>
                  <Badge variant="outline" className="text-xs">
                    {currentStep + 1} of {tourSteps.length}
                  </Badge>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={onSkip}
                aria-label="Close tour"
                className="w-10 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Content */}
            <div className="space-y-3">
              <p className="text-sm text-gray-700">
                {currentTourStep.description}
              </p>
              
              {currentStep === 2 && (
                <p className="text-sm text-amber-700">Sample data loaded. It replaced the traffic in the calculator.</p>
              )}

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                <div className="flex items-start gap-2">
                  <Zap className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-blue-700 font-medium">
                    {currentTourStep.highlight}
                  </p>
                </div>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-4 mb-3">
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>Progress</span>
                <span>{Math.round(((currentStep + 1) / tourSteps.length) * 100)}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${((currentStep + 1) / tourSteps.length) * 100}%` }}
                />
              </div>
            </div>

            {/* Navigation */}
            <div className="space-y-2">
              {/* Special button for sample data step */}
              {currentStep === 1 && onPopulateSampleData && !isDataPopulated && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    await handleDataPopulation();
                    nextStep();
                  }}
                  disabled={isUpdating}
                  className="w-full"
                >
                  {isUpdating ? 'Loading...' : 'Try with Sample Data'}
                </Button>
              )}
              
              <div className="flex justify-between items-center">
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={prevStep}
                    disabled={currentStep === 0 || isUpdating}
                                      >
                    <ChevronLeft className="h-3 w-3 mr-1" />
                    Back
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onSkip}
                    disabled={isUpdating}
                                      >
                    Skip
                  </Button>
                </div>
                
                <Button
                  onClick={nextStep}
                  disabled={isUpdating}
                  size="sm"
                                  >
                  {isUpdating ? 'Updating...' : currentStep === tourSteps.length - 1 ? (
                    'Complete Tour'
                  ) : (
                    <>
                      Next
                      <ChevronRight className="h-3 w-3 ml-1" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
};

export default GuidedTour;
