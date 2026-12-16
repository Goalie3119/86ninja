import {defineArrayMember, defineField, defineType} from 'sanity'

// Recent Builds slider. One document holding a drag-to-reorder list of photos and videos.
export const gallery = defineType({
  name: 'gallery',
  title: 'Gallery',
  type: 'document',
  fields: [
    defineField({
      name: 'items',
      title: 'Photos and Videos',
      description: 'Drag to reorder. The first one shows first in the slider.',
      type: 'array',
      of: [
        defineArrayMember({
          name: 'photo',
          title: 'Photo',
          type: 'image',
          options: {hotspot: true},
          fields: [
            defineField({name: 'caption', title: 'Caption', type: 'string'}),
            defineField({
              name: 'alt',
              title: 'Describe the Photo',
              type: 'string',
              description: 'For people using screen readers, e.g. "White GR86 with a blue starlight headliner".',
            }),
          ],
        }),
        defineArrayMember({
          name: 'video',
          title: 'Video',
          type: 'file',
          options: {accept: 'video/mp4,video/webm,video/quicktime'},
          fields: [defineField({name: 'caption', title: 'Caption', type: 'string'})],
        }),
      ],
    }),
  ],
  preview: {prepare: () => ({title: 'Gallery'})},
})
