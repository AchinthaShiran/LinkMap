import { AnthropicVertex } from '@anthropic-ai/vertex-sdk';
import { GoogleAuth } from 'google-auth-library';
import type { Env, ProviderStatus } from '../types.js';
import { AnthropicSdkProvider, type MessagesClient } from './anthropic-sdk-provider.js';

export const VERTEX_DEFAULT_MODEL = 'claude-opus-5-5';

/**
 * Claude on Google Vertex AI. Project and region come from ANTHROPIC_VERTEX_PROJECT_ID and
 * CLOUD_ML_REGION; Google credentials from Application Default Credentials (gcloud).
 */
export class VertexProvider extends AnthropicSdkProvider {
  readonly id = 'vertex' as const;
  readonly label = 'Vertex AI';
  private sdk?: AnthropicVertex;

  constructor(
    model: string,
    private readonly env: Env,
  ) {
    super(model || VERTEX_DEFAULT_MODEL);
  }

  async status(): Promise<ProviderStatus> {
    const problems: string[] = [];
    if (!this.env.ANTHROPIC_VERTEX_PROJECT_ID)
      problems.push('Set ANTHROPIC_VERTEX_PROJECT_ID to your Google Cloud project.');
    if (!this.env.CLOUD_ML_REGION)
      problems.push('Set CLOUD_ML_REGION, for example "global" or "us-east5".');
    if (problems.length > 0)
      return { ready: false, summary: 'Vertex AI is not configured', problems };
    return {
      ready: true,
      summary: `Project ${this.env.ANTHROPIC_VERTEX_PROJECT_ID}, region ${this.env.CLOUD_ML_REGION}. Sign-in comes from gcloud.`,
      problems: [],
    };
  }

  protected client(): MessagesClient {
    this.sdk ??= new AnthropicVertex({
      projectId: this.env.ANTHROPIC_VERTEX_PROJECT_ID ?? null,
      region: this.env.CLOUD_ML_REGION ?? null,
      // A key file saved in LinkMap is not in process.env, so hand it to the auth client.
      ...(this.env.GOOGLE_APPLICATION_CREDENTIALS
        ? {
            googleAuth: new GoogleAuth({
              keyFilename: this.env.GOOGLE_APPLICATION_CREDENTIALS,
              scopes: ['https://www.googleapis.com/auth/cloud-platform'],
            }),
          }
        : {}),
    });
    return this.sdk as unknown as MessagesClient;
  }

  protected override open(
    params: Parameters<AnthropicSdkProvider['open']>[0],
    signal?: AbortSignal,
  ) {
    return super.open({ ...params, output_config: { effort: 'high' } } as typeof params, signal);
  }
}
