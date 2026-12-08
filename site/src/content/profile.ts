/**
 * Identity and contact details shown on the site.
 *
 * Deliberately no email address anywhere. A mailto on an indexed page is
 * guaranteed to be scraped, and a .edu address stops working at graduation.
 * Contact routes through LinkedIn and GitHub instead.
 */

/** Placeholder sentinel. Links set to this are hidden rather than shipped broken. */
export const TODO = 'TODO';

export const PROFILE = {
  name: 'Steven G. Lewis',
  /** Concrete and specific. Not "I turn ideas into reality". */
  headline: 'Simulation and systems engineer',
  subhead:
    'I build simulation software for spacecraft — orbital mechanics, atmospheric drag, state estimation — and games when I want to think about systems instead of physics.',
  location: 'University of Maryland, College Park',

  about: [
    'I write the kind of software that has to agree with reality: orbital propagators, Kalman filters, drag models. Most of my work so far has been aerospace simulation for undergraduate research — estimating upper-atmosphere density from satellite tracking data, and modelling how a CubeSat’s drag changes as it tumbles.',
    'What I have learned to care about from that work is the unglamorous part: making sure the model you estimate with and the model you compare against cannot quietly disagree, knowing when a filter is making things worse, and being able to tell a real physics error from a measurement-methodology artifact. Several of the bugs described on this site were that second kind, and finding them taught me more than the features did.',
    'Outside research I build game systems, mostly because combat design is a satisfyingly different flavour of the same problem — tune a number, watch an emergent consequence.',
  ],

  links: {
    github: 'https://github.com/steveo5150',
    linkedin: 'https://www.linkedin.com/in/steven-lewis-a597ab2b0',
    /*
      Reviewed before committing: the PDF contains no phone number, no street
      address and no ZIP code. It does carry a personal Gmail address as a
      clickable link, which is normal for a résumé but is the one piece of
      contact information this site otherwise deliberately withholds. Swap the
      file if that trade is not wanted.
    */
    resume: `${import.meta.env.BASE_URL}resume.pdf`,
  },
} as const;

export const hasLink = (value: string): boolean => value !== TODO && value.length > 0;
