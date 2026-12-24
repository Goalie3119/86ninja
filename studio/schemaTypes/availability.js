import {defineField, defineType} from 'sanity'

// "Sat, Jan 10, 2:00 PM" in Tampa time, however the Studio's computer is set
export const formatTime = (iso) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })

// Open times customers can pick in the booking form. A time someone requests is held for them
// (see Requested Times) and stops showing on the site. Past times hide on their own.
export const availability = defineType({
  name: 'availability',
  title: 'Availability',
  type: 'document',
  fields: [
    defineField({
      name: 'times',
      title: 'Open Times',
      description:
        "Add each time you can start an install, then Publish. When nothing is listed, customers pick their own date and time like before.",
      type: 'array',
      of: [
        {
          type: 'object',
          name: 'openTime',
          title: 'Open Time',
          fields: [
            defineField({
              name: 'start',
              title: 'Start Time',
              type: 'datetime',
              options: {timeStep: 15},
              validation: (r) => [
                r.required(),
                // Matches the website, which skips times starting in less than 2 hours
                r.custom((v) => !v || Date.parse(v) > Date.now() + 2 * 60 * 60 * 1000 ||
                  "This time is in the past or less than 2 hours away, so it won't show on the booking page.").warning(),
              ],
            }),
          ],
          preview: {
            select: {start: 'start'},
            prepare: ({start}) => ({
              title: start ? formatTime(start) : 'Pick a time',
              subtitle: start && Date.parse(start) <= Date.now() + 2 * 60 * 60 * 1000 ? "Too soon or past: not shown on the site" : undefined,
            }),
          },
        },
      ],
    }),
  ],
})
