import {defineField, defineType} from 'sanity'
import {formatTime} from './availability'

// Saved by the website when a customer requests one of the open times, so no one else can pick
// it. Delete one to offer that time again (for example, if the booking falls through).
export const slotHold = defineType({
  name: 'slotHold',
  title: 'Requested Time',
  type: 'document',
  readOnly: true,
  fields: [
    defineField({name: 'start', title: 'Time', type: 'datetime'}),
    defineField({name: 'customer', title: 'Customer', type: 'string'}),
    defineField({name: 'phone', title: 'Phone', type: 'string'}),
    defineField({name: 'bookingRef', title: 'Booking Reference', type: 'string'}),
    defineField({name: 'requestedAt', title: 'Requested', type: 'datetime'}),
    defineField({name: 'slotKey', title: 'Open Time ID', type: 'string', hidden: true}),
  ],
  orderings: [{title: 'Soonest First', name: 'soonest', by: [{field: 'start', direction: 'asc'}]}],
  preview: {
    select: {start: 'start', customer: 'customer', phone: 'phone'},
    prepare: ({start, customer, phone}) => ({
      title: start ? formatTime(start) : 'Requested time',
      subtitle: [customer, phone].filter(Boolean).join(' · '),
    }),
  },
})
