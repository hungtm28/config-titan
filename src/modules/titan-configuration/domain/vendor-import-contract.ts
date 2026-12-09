export const VENDOR_SERVICE_IMPORT_CONTRACT = {
  createOrModifyList: {
    method: 'POST',
    path: '/api/v1/servicesmngt/services',
    requestSchema: 'array of Service objects',
    responseSchemas: {
      200: 'TemplateModificationMessages',
      204: 'no body',
      400: 'array of Error',
    },
    roles: ['Api', 'Operator', 'Administrator'],
  },
  createOrModifyOne: {
    method: 'PUT',
    path: '/api/v1/servicesmngt/services/{UID}',
    requestSchema: 'Service object',
    responseSchemas: {
      200: 'TemplateModificationMessages',
      201: 'no body; created',
      204: 'no body; modified',
      400: 'array of Error',
    },
    roles: ['Api', 'Operator', 'Administrator'],
  },
  validate: {
    method: 'POST',
    path: '/api/v1/servicesmngt/services/validate',
    requestSchema: 'one Service object',
    responseSchemas: {
      204: 'no body; validation accepted',
      400: 'array of Error',
      404: 'array of Error',
    },
    roles: ['Api', 'Operator', 'Administrator'],
  },
  verify: {
    method: 'GET',
    path: '/api/v1/servicesmngt/services/{UID}',
    responseSchemas: {
      200: 'complete Service including Device.Template',
      400: 'array of Error',
      404: 'array of Error',
    },
    roles: ['Everyone'],
  },
} as const;

export type VendorImportDecision =
  | { safe: true; outcome: 'created-with-messages' | 'created' | 'validated' }
  | { safe: false; reason: string };

export function classifyVendorValidationResponse(status: number): VendorImportDecision {
  if (status === 204) return { safe: true, outcome: 'validated' };
  if (status === 400) return { safe: false, reason: 'VENDOR_VALIDATION_REJECTED' };
  if (status === 404) return { safe: false, reason: 'VENDOR_VALIDATION_RESOURCE_NOT_FOUND' };
  return { safe: false, reason: 'VENDOR_RESPONSE_UNVERIFIED' };
}

export function classifyVendorCreateResponse(status: number): VendorImportDecision {
  if (status === 201) return { safe: true, outcome: 'created' };
  if (status === 200) return { safe: true, outcome: 'created-with-messages' };
  return {
    safe: false,
    reason: status === 204
      ? 'VENDOR_RESPONSE_MODIFIED_EXISTING'
      : 'VENDOR_RESPONSE_UNVERIFIED',
  };
}

export function hasCreateOnlyPreconditions(input: {
  jobUidAbsent: boolean;
  templateUidAbsent: boolean;
  serviceValidationAccepted: boolean;
}) {
  return input.jobUidAbsent
    && input.templateUidAbsent
    && input.serviceValidationAccepted;
}

