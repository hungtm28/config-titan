export type TitanPreflightDiagnostic = {
  stage: 'vendor-validation';
  method: 'POST';
  endpointPath: '/api/v1/servicesmngt/services/validate';
  status: number | null;
  contentType: string | null;
  responseBodyLength: number | null;
  durationMs: number;
  reason: string;
  sanitizedVendorError?: string;
  responseShape?: ValidationResponseShape;
};

export type ValidationResponseShape =
  | 'empty-body'
  | 'empty-json-array'
  | 'empty-json-object'
  | 'non-empty-json-array'
  | 'non-empty-json-object'
  | 'invalid-json'
  | 'unexpected-response-type';

export class TitanPreflightDiagnosticError extends Error {
  constructor(
    code: string,
    readonly diagnostic: TitanPreflightDiagnostic,
  ) {
    super(code);
    this.name = 'TitanPreflightDiagnosticError';
  }
}

