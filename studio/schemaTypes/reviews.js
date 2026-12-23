import {defineArrayMember, defineField, defineType} from 'sanity'

// What Customers Say. One document holding a drag-to-reorder list of reviews.
export const reviews = defineType({
  name: 'reviews',
  title: 'Reviews',
  type: 'document',
  fields: [
    defineField({
      name: 'items',
      title: 'Reviews',
      description: 'Reviews you add yourself. Drag to reorder. Reviews customers send in are under Customer Reviews; the site shows these first, then approved customer reviews.',
      type: 'array',
      of: [
        defineArrayMember({
          name: 'review',
          title: 'Review',
          type: 'object',
          fields: [
            defineField({name: 'name', title: 'Customer Name', type: 'string', validation: (r) => r.required()}),
            defineField({name: 'car', title: 'Car', type: 'string', description: 'e.g. 2022 GR86'}),
            defineField({name: 'work', title: 'Work Done', type: 'string', description: 'e.g. 1,000-star headliner'}),
            defineField({
              name: 'stars',
              title: 'Stars',
              type: 'number',
              initialValue: 5,
              options: {list: [5, 4, 3, 2, 1], layout: 'radio', direction: 'horizontal'},
              validation: (r) => r.required().min(1).max(5),
            }),
            defineField({
              name: 'featured',
              title: 'Featured',
              type: 'boolean',
              initialValue: false,
              description: 'Shows as the big review. Turn it on for one review only.',
            }),
            defineField({name: 'text', title: 'Review', type: 'text', rows: 4, validation: (r) => r.required()}),
          ],
          preview: {
            select: {name: 'name', stars: 'stars', text: 'text', featured: 'featured'},
            prepare: ({name, stars, text, featured}) => ({
              title: `${featured ? '★ Featured: ' : ''}${name || 'Unnamed'} (${stars || 5}/5)`,
              subtitle: text,
            }),
          },
        }),
      ],
    }),
  ],
  preview: {prepare: () => ({title: 'Reviews'})},
})
