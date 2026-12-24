import {siteText} from './siteText'
import {gallery} from './gallery'
import {reviews} from './reviews'
import {customerReview} from './customerReview'
import {availability} from './availability'
import {slotHold} from './slotHold'

export const schemaTypes = [siteText, gallery, reviews, availability, customerReview, slotHold]

// Each of these is a single document (one Site Text, one Gallery, one Reviews list, one Availability)
export const SINGLETONS = [
  {type: 'siteText', title: 'Site Text'},
  {type: 'gallery', title: 'Gallery'},
  {type: 'reviews', title: 'Reviews'},
  {type: 'availability', title: 'Availability'},
]
