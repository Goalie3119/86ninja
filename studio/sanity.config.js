import {defineConfig} from 'sanity'
import {structureTool} from 'sanity/structure'
import {schemaTypes, SINGLETONS} from './schemaTypes'
import {PROJECT_ID, DATASET} from './sanity.project'

const singletonTypes = new Set(SINGLETONS.map((s) => s.type))

export default defineConfig({
  name: 'dojoglow',
  title: 'Dojoglow Website',
  projectId: PROJECT_ID,
  dataset: DATASET,

  plugins: [
    structureTool({
      // A plain menu: the three single documents, then reviews sent in by customers
      structure: (S) =>
        S.list()
          .title('Website')
          .items([
            ...SINGLETONS.map(({type, title}) =>
              S.listItem().title(title).id(type).child(S.document().schemaType(type).documentId(type).title(title)),
            ),
            S.divider(),
            S.listItem()
              .title('Customer Reviews')
              .id('customerReview')
              .child(
                S.documentTypeList('customerReview')
                  .title('Customer Reviews (Publish to Approve)')
                  .defaultOrdering([{field: 'submittedAt', direction: 'desc'}]),
              ),
          ]),
    }),
  ],

  schema: {
    types: schemaTypes,
    // No "create new" for the single documents, or for customer reviews (customers send those)
    templates: (templates) =>
      templates.filter(({schemaType}) => !singletonTypes.has(schemaType) && schemaType !== 'customerReview'),
  },

  document: {
    // Only publish/discard for the single documents (no delete or duplicate)
    actions: (actions, {schemaType}) =>
      singletonTypes.has(schemaType)
        ? actions.filter(({action}) => ['publish', 'discardChanges', 'restore'].includes(action))
        : actions,
  },
})
