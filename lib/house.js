// What plays when nobody has picked anything, and the one-tap picks on the phone.
export const HOUSE = `
Mr. Brightside | The Killers
Levitating | Dua Lipa
Yeah! | Usher
One More Time | Daft Punk
Dancing On My Own | Robyn
Espresso | Sabrina Carpenter
I Wanna Dance with Somebody | Whitney Houston
Feel So Close | Calvin Harris
Hey Ya! | Outkast
Titanium | David Guetta
Pink Pony Club | Chappell Roan
Blinding Lights | The Weeknd
Party in the U.S.A. | Miley Cyrus
Get Lucky | Daft Punk
September | Earth, Wind & Fire
We Found Love | Rihanna
Dynamite | Taio Cruz
Shut Up and Dance | WALK THE MOON
I Gotta Feeling | Black Eyed Peas
Crazy In Love | Beyonce
Don't Stop Me Now | Queen
Wake Me Up | Avicii
Low | Flo Rida
Midnight City | M83
Dancing Queen | ABBA
Starships | Nicki Minaj
Uptown Funk | Mark Ronson
Give Me Everything | Pitbull
Ms. Jackson | Outkast
Electric Feel | MGMT
Good as Hell | Lizzo
Temperature | Sean Paul
All Night Long | Lionel Richie
Levels | Avicii
Rasputin | Boney M.
Super Bass | Nicki Minaj
Don't You Want Me | The Human League
Industry Baby | Lil Nas X
Around the World | Daft Punk
Closing Time | Semisonic
`.trim().split('\n').map((l) => l.split(' | '));

export const MIDNIGHT_FALLBACK = 'Midnight City';
export const MIDNIGHT_IDEAS = ['Midnight City', 'One More Time', 'Dancing On My Own', 'I Gotta Feeling', 'Mr. Brightside', 'Titanium', "Don't Stop Me Now", 'All Night Long', 'Wake Me Up', 'Feel So Close'];
