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
      // A plain menu: the single documents, then what customers send in (times they requested, reviews)
      structure: (S) =>
        S.list()
          .title('Website')
          .items([
            ...SINGLETONS.map(({type, title}) =>
              S.listItem().title(title).id(type).child(S.document().schemaType(type).documentId(type).title(title)),
            ),
            S.divider(),
            S.listItem()
              .title('Requested Times')
              .id('slotHold')
              .child(
                S.documentTypeList('slotHold')
                  .title('Requested Times (Delete to Offer Again)')
                  .defaultOrdering([{field: 'start', direction: 'asc'}]),
              ),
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
    // No "create new" for the single documents, customer reviews or requested times (customers send those)
    templates: (templates) =>
      templates.filter(({schemaType}) => !singletonTypes.has(schemaType) && !['customerReview', 'slotHold'].includes(schemaType)),
  },

  document: {
    // Only publish/discard for the single documents (no delete or duplicate). Requested times only
    // get Delete: publishing one would make the customer's name and phone public.
    actions: (actions, {schemaType}) =>
      singletonTypes.has(schemaType)
        ? actions.filter(({action}) => ['publish', 'discardChanges', 'restore'].includes(action))
        : schemaType === 'slotHold'
          ? actions.filter(({action}) => action === 'delete')
          : actions,
  },
})
