const TARGETS = Object.freeze({
  production: Object.freeze({ environment: 'production', ref: 'chrxtsohxazngabdcpzb', name: "mecgrecruitment's Project" }),
  staging: Object.freeze({ environment: 'staging', ref: 'pvyrzwxivtngguvopuiz' }),
});

// The production runbook keeps its fixed default. No URL, inferred environment,
// or free-form project reference can change the target of this verifier.
export function supabaseTarget(args) {
  if (!args.length) return TARGETS.production;
  if (args.length !== 2 || args[0] !== '--environment' || !Object.hasOwn(TARGETS, args[1])) {
    throw new Error('Use --environment production or --environment staging');
  }
  return TARGETS[args[1]];
}

export function checkedOrigin(target, configuredUrl, linkedRef) {
  const origin = `https://${target.ref}.supabase.co`;
  if (configuredUrl !== origin && configuredUrl !== origin + '/') {
    throw new Error(`The configured URL does not match MECG ${target.environment} (${target.ref})`);
  }
  if (linkedRef !== target.ref) {
    throw new Error(`The CLI link does not match MECG ${target.environment} (${target.ref})`);
  }
  return origin;
}

export function checkedProject(target, projects) {
  const matching = Array.isArray(projects) ? projects.filter((project) => project?.ref === target.ref) : [];
  if (matching.length !== 1) throw new Error(`The MECG ${target.environment} project is unavailable to this account`);
  const project = matching[0];
  if ((target.name && project.name !== target.name) || typeof project.name !== 'string' || !project.name.trim()) {
    throw new Error('The linked project name could not be verified');
  }
  if (project.status !== 'ACTIVE_HEALTHY') throw new Error('The linked project is not healthy');
  return project;
}

export function checkProjectKeys(target, keys, publishableKey, serviceRoleKey) {
  if (!Array.isArray(keys) || !keys.some((row) => row?.type === 'publishable' && publishableKey && row.api_key === publishableKey)) {
    throw new Error('The configured publishable key does not match the selected MECG project');
  }
  // Never pass a production key to staging if the local sets got mixed.
  if (target.environment === 'staging' && !keys.some((row) => row && serviceRoleKey && row.api_key === serviceRoleKey
    && (row.type === 'secret' || row.name === 'service_role'))) {
    throw new Error('The staging administration key could not be matched to the staging project');
  }
}
