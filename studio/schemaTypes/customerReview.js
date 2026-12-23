import {defineField, defineType} from 'sanity'

// A review a customer sent through their private review link (dojoglow.com/review).
// It arrives as an unpublished draft, which the website can't see. Publish = approve and show it
// on the site; Delete = reject it. Reviews he adds himself go in the Reviews list instead.
export const customerReview = defineType({
  name: 'customerReview',
  title: 'Customer Review',
  type: 'document',
  fields: [
    defineField({name: 'name', title: 'Customer Name', type: 'string', validation: (r) => r.required()}),
    defineField({name: 'car', title: 'Car', type: 'string'}),
    defineField({name: 'work', title: 'Work Done', type: 'string'}),
    defineField({
      name: 'stars',
      title: 'Stars',
      type: 'number',
      options: {list: [5, 4, 3, 2, 1], layout: 'radio', direction: 'horizontal'},
      validation: (r) => r.required().min(1).max(5),
    }),
    defineField({name: 'text', title: 'Review', type: 'text', rows: 5, validation: (r) => r.required()}),
    defineField({
      name: 'featured',
      title: 'Featured',
      type: 'boolean',
      initialValue: false,
      description: 'Shows as the big review on the site. Use on one review at most.',
    }),
    defineField({name: 'bookingRef', title: 'Booking Reference', type: 'string', readOnly: true}),
    defineField({name: 'submittedAt', title: 'Submitted', type: 'datetime', readOnly: true}),
  ],
  orderings: [{title: 'Newest First', name: 'newest', by: [{field: 'submittedAt', direction: 'desc'}]}],
  preview: {
    select: {name: 'name', stars: 'stars', text: 'text', car: 'car'},
    prepare: ({name, stars, text, car}) => ({
      title: `${name || 'Unnamed'} (${stars || '?'}/5)${car ? ` · ${car}` : ''}`,
      subtitle: text,
    }),
  },
})
