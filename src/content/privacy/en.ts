import type { PrivacyText } from "./types";

export const en: PrivacyText = {
  unknown: "contact details have not been added yet",
  sections: [
    {
      title: "Who is responsible for the data",
      lines: ["{operator}. Write here with any question or request about your data."],
    },
    {
      title: "What is stored",
      lines: [
        "Account: your e-mail address and name from Google. The app never sees your Google password. Google also passes a link to your profile picture, which the app does not use.",
        "Diary and body: food and water by day, weight, measurements, sex, date of birth, height, activity, goal and daily targets.",
        "Home: recipes, stock, shopping list, prices of purchases, plans.",
        "Messages: what you write to the family, a trainer or a client, photos and offers of food, and the mark that an offer was used.",
        "Technical: the invitation you came with, the time of your consent, reminder settings, the number of AI and search requests a day, and errors of the app without food or weight in them.",
      ],
    },
    {
      title: "Why, and on what basis",
      lines: [
        "The data is used only to run the app: to keep the diary, work out targets, suggest food and send the reminders you turned on.",
        "Weight, measurements and food may count as health data. They are processed with your explicit consent (Article 9(2)(a) GDPR); the rest is needed to give you the service itself (Article 6(1)(b)). The error log and daily limits protect the service (Article 6(1)(f)).",
        "There are no ads and the data is not sold. No automated decisions are made about you: targets and tips are only suggestions, not medical advice.",
      ],
    },
    {
      title: "Who else sees the data",
      lines: [
        "Members of your family in the app see the shared stock, the shopping list, the history of the stock, your name and what you set aside for a dish: its name and the day. They do not see your diary, weight or targets.",
        "A trainer, if you entered their code, sees your name, targets, names of meals and daily totals, but not single entries, weight or stock.",
        "Messages, photos and offers are seen only by those in the conversation: the family has a shared one, a trainer and a client have their own. A new person in the family does not see what was written before they came. The AI does not get the messages.",
        "The administrator of the app runs the database and could technically open the data in it. They do so only to fix a fault or to answer your request.",
      ],
    },
    {
      title: "Which services take part",
      lines: [
        "Supabase keeps the database, the photos from conversations and accounts. Vercel serves the app. Google confirms who you are.",
        "Cloudflare Workers AI answers when you use the AI: it gets your question, the photo of a label, and the diary entries, targets, recipes and stock needed for the answer. Your name, e-mail address and weight are not sent unless you write them in a question. If you connected your own AI (OpenRouter, OpenAI or Claude), the questions go there.",
        "Open Food Facts and USDA get a barcode or the name of a food, but not who asked. The site of a recipe sees a request from our server, not from you.",
        "Notifications are delivered by the service of your browser or phone (Apple, Google or Mozilla). A notification about a message has only the name of the sender, without the text or dishes.",
        "Some of these companies are in the USA. Data goes there under EU rules: standard contractual clauses or the EU-US Data Privacy Framework.",
      ],
    },
    {
      title: "How long it is kept",
      lines: [
        "As long as you have an account. When you delete it, the data is deleted from the database at once and cannot be brought back. Technical copies of the services may keep it for a short time.",
        "A message can be deleted for everybody in the conversation. The conversation with a trainer is deleted when you stop working together; you no longer see the one of the family once you leave it. Your messages to the family are kept as long as the family and your account exist.",
        "A photo in a conversation is kept for 7 days, then the file is deleted. If the message, the conversation or the account is deleted earlier, the photo stops opening at once and the file is deleted within two hours. The app takes the place and time of the shot out of a photo before sending it.",
        "The shared stock and shopping list stay with your family. A food that you added and the family uses stays with them, with no link to you.",
        "The error log is deleted after 30 days; unused invitations stop working after 14 days.",
      ],
    },
    {
      title: "What is on your device",
      lines: [
        "A copy of the diary so that the app works offline, drafts, your talk with the AI and settings, and cookies for signing in and for the language. There are no tracking cookies and no analytics.",
        "When you sign out, the diary leaves the screen. On somebody else’s device, also clear the data of the site in the browser.",
      ],
    },
    {
      title: "Your rights",
      lines: [
        "In “Profile and targets” you can download all your data and delete the account, which also withdraws your consent. What was done before that remains lawful.",
        "You can correct the data in the app. To restrict the processing, object to it or ask a question, write to the address above.",
        "If you think the data is handled wrongly, you can complain to a supervisory authority. In Latvia it is Datu valsts inspekcija, dvi.gov.lv.",
      ],
    },
    {
      title: "Age and changes",
      lines: [
        "The app is for people aged 18 or over.",
        "If the meaning of this policy changes, the app will ask for your consent again.",
      ],
    },
  ],
};
