import React from 'react';
import ptuModels from '../../ptu_supported_models.json';
import enhancedModelConfig from '../../enhanced_model_config.json';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { ExternalLink } from './Primitives';

const SIZING_URL = 'https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/provisioned-throughput-sizing';

export function ThroughputTable({ selectedModel }) {
  const models = Object.entries(enhancedModelConfig.models).filter(([id]) => ptuModels.ptu_supported_models[id]);
  return (
    <div className="min-w-0">
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Throughput by model">
        <table className="w-full min-w-[600px] border-collapse text-sm" data-testid="throughput-table">
          <thead>
            <tr className="border-b text-left">
              <th scope="col" className="py-2 pr-3">Model</th>
              <th scope="col" className="px-3 py-2 text-right">Input TPM / PTU</th>
              <th scope="col" className="px-3 py-2 text-right">Output Weight</th>
              <th scope="col" className="px-3 py-2 text-right">Cached Input Weight</th>
              <th scope="col" className="py-2 pl-3">Source</th>
            </tr>
          </thead>
          <tbody>
            {models.map(([id, model]) => (
              <tr key={id} aria-current={id === selectedModel || undefined} className={cn('border-b', id === selectedModel && 'bg-blue-50 font-semibold')}>
                <th scope="row" className={cn('py-2 pr-3 text-left', id === selectedModel ? 'pl-2 font-semibold' : 'font-normal')}>{model.name || id}</th>
                <td className="px-3 py-2 text-right tabular-nums">
                  {model.throughput_per_ptu?.toLocaleString()}
                  {model.deployments.dataZone?.throughput_per_ptu ? ` (Data Zone: ${model.deployments.dataZone.throughput_per_ptu.toLocaleString()})` : ''}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{model.output_weight}×</td>
                <td className="px-3 py-2 text-right tabular-nums">{model.cached_input_weight}×</td>
                <td className="py-2 pl-3 text-muted-foreground">{model.output_weight_source || 'MS Learn'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        Your selected model (<strong>{enhancedModelConfig.models[selectedModel]?.name || selectedModel}</strong>) is highlighted. Values sourced from{' '}
        <ExternalLink href={SIZING_URL}>Microsoft Learn</ExternalLink>. If you spot discrepancies, please{' '}
        <ExternalLink href="https://github.com/ricmmartins/azureptucalc/issues">open an issue</ExternalLink>.
      </p>
    </div>
  );
}

export function ThroughputDialog({ open, onOpenChange, selectedModel }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Throughput per PTU &amp; KQL Analysis</DialogTitle>
          <DialogDescription>How the query turns input and output tokens into PTUs.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4 text-[15px]">
          <p>
            Each model has a different <strong>throughput capacity per PTU</strong> (input tokens per minute per PTU) and an <strong>output token weight</strong> that
            reflects how much more capacity output tokens consume compared to input tokens. Microsoft publishes these values in the{' '}
            <ExternalLink href={`${SIZING_URL}#latest-azure-openai-models`}>provisioned throughput table</ExternalLink>.
          </p>
          <div className="notice-info grid gap-2">
            <h3 className="font-semibold">How Output Weighting Works</h3>
            <p>PTU capacity is measured in input tokens per minute. Output tokens consume more capacity, so they are weighted:</p>
            <p className="font-semibold">Normalized TPM = Uncached Input + (Cached Weight × Cached Input) + (Output Weight × Output)</p>
            <p>
              For example, with GPT-4.1 (weight 4×), producing 100 output tokens uses the same PTU capacity as 400 input tokens.
              Cached input consumes no capacity up to GPT-5.6 and on non-OpenAI models. On GPT-6 it consumes 0.1 of an input token, and 0.05 from GPT-6.1 on.
            </p>
          </div>
          <h3 className="text-lg font-semibold">All PTU-Supported Models</h3>
          <ThroughputTable selectedModel={selectedModel} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
