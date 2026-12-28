# Walls stay in the browser, with no sign-up

A person adds a first rejection with no account, and the whole wall stays in the browser database (IndexedDB). We chose this so that a new visitor starts at once, and so that the first version needs no server and no moderation. People share a wall as a picture, not as a public link.

## Considered Options

- Accounts from the start: walls are safe and open on any device. We rejected this because sign-up slows the first entry and adds a server before we know that people want the product.
- Public links to a frozen wall: we rejected this because strangers can then publish content on our site, and we must handle abuse and deletion.

## Consequences

- A wall does not move between devices by itself. The person downloads a backup file and loads it on the other device.
- The browser can delete the wall. For example, Safari can delete it after seven days of browser use without a visit. The app reminds the person to make a backup.
