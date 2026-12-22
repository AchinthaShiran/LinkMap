import {
  collectConstants,
  collectImports,
  type ExtractorPlugin,
  evaluateString,
  hasDependency,
  isTestPath,
  type PackageJson,
  type ProjectDetector,
} from '@linkmap/plugin-sdk';

const PRODUCER = 'fw-express@1';
const ROUTE_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'all', 'head', 'options']);

export const expressDetector: ProjectDetector = {
  name: 'express',
  detect: (_root, pkg: PackageJson | undefined) =>
    hasDependency(pkg, 'express') ? ['express-service'] : [],
};

/** A router mounted under a prefix: app.use('/api/orders', ordersRouter). */
export interface ExpressMount {
  prefix: string;
  /** Local variable name of the mounted router. */
  router: string;
  /** Module it was imported from, when not defined in the same file. */
  importedFrom?: string;
  /** Variable the router was mounted on, e.g. "app" or a parent router. */
  mountedOn: string;
}

/**
 * Declares an endpoint node for every app.get/router.post(...) call. The path stored
 * is local to the router; the linker composes full paths from the mounts recorded
 * in the file's props.
 */
export const expressPlugin: ExtractorPlugin = {
  name: 'fw-express',
  version: '2',
  phase: 'declare',
  languages: ['typescript', 'tsx', 'javascript'],
  appliesTo: (project) => project.types.includes('express-service'),
  extract(ctx) {
    // Tests spin up throwaway apps; their routes are not part of the system.
    if (isTestPath(ctx.file.path)) return;
    const root = ctx.file.tree.rootNode;
    const constants = collectConstants(root);
    const imports = collectImports(root);
    const mounts: ExpressMount[] = [];

    for (const call of root.descendantsOfType('call_expression')) {
      const callee = call.childForFieldName('function');
      if (callee?.type !== 'member_expression') continue;
      const object = callee.childForFieldName('object');
      const method = callee.childForFieldName('property')?.text;
      const args = call.childForFieldName('arguments')?.namedChildren ?? [];
      if (!object || !method || !args[0]) continue;

      if (method === 'use') {
        const prefix = evaluateString(args[0], constants)?.value;
        const router = args.at(-1);
        if (prefix?.startsWith('/') && router?.type === 'identifier') {
          const importedFrom = imports.get(router.text);
          mounts.push({
            prefix,
            router: router.text,
            mountedOn: object.text,
            ...(importedFrom ? { importedFrom } : {}),
          });
        }
        continue;
      }

      if (!ROUTE_METHODS.has(method)) continue;
      const path = evaluateString(args[0], constants)?.value;
      if (!path?.startsWith('/')) continue;

      const httpMethod = method === 'all' ? '*' : method.toUpperCase();
      const endpointId = ctx.facts.declare({
        kind: 'endpoint',
        name: `${httpMethod} ${path}`,
        qualifiedName: `${object.text}.${method}(${path})`,
        syntax: call,
        props: { method: httpMethod, localPath: path, router: object.text, framework: 'express' },
      });

      // Named handlers: router.get('/x', auth, getOrder) -> endpoint calls getOrder.
      for (const handler of args.slice(1)) {
        if (handler.type === 'identifier') {
          const importedFrom = imports.get(handler.text);
          ctx.facts.symbolRef(handler, PRODUCER, {
            kind: 'calls',
            name: handler.text,
            fromNodeId: endpointId,
            ...(importedFrom ? { importedFrom } : {}),
          });
        } else if (handler.type === 'member_expression') {
          const name = handler.childForFieldName('property')?.text;
          if (name)
            ctx.facts.symbolRef(handler, PRODUCER, { kind: 'calls', name, fromNodeId: endpointId });
        }
      }
    }

    // Which local names are routers or apps, and what is exported as default.
    const routers = root
      .descendantsOfType('variable_declarator')
      .filter((d) => /(^|\.)(Router|express)\(\)$/.test(d.childForFieldName('value')?.text ?? ''))
      .map((d) => d.childForFieldName('name')?.text)
      .filter((n): n is string => Boolean(n));
    const defaultExport = root
      .descendantsOfType('export_statement')
      .find((s) => s.text.startsWith('export default'))
      ?.namedChildren.at(-1)?.text;
    const moduleExports = root
      .descendantsOfType('assignment_expression')
      .find((a) => a.childForFieldName('left')?.text === 'module.exports')
      ?.childForFieldName('right')?.text;

    ctx.facts.setFileProps({
      express: { mounts, routers, defaultExport: defaultExport ?? moduleExports ?? null },
    });
  },
};
