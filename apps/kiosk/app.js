
// TOKYO BYTES - CUSTOMER KIOSK

import { makeCart } from '../shared/cart.js';
import { $ } from '../shared/api.js';

// ========================================
// MAIN DISHES, DRINKS AND DESSERT IMAGES
// ========================================

const foodImages = {

    // MAIN DISHES
    'Katsu Curry - Original': 'katsu-original.jpg',
    'Katsu Curry - Spicy': 'katsu-spicy.jpg',
    'Shoyu Ramen': 'shoyu-ramen.jpg',
    'Sushi Rolls': 'sushi-rolls.jpg',
    'Takoyaki (6 pcs)': 'takoyaki.jpg',

    // DRINKS
    'Matcha - Small': 'matcha-small.jpg',
    'Matcha - Medium': 'matcha-medium.jpg',
    'Matcha - Large': 'matcha-large.jpg',
    'Soda': 'soda.jpg',
    'Milk': 'milk.jpg',

    // DESSERTS
    'Dango': 'dango.jpg',
    'Pudding': 'pudding.jpg',

    'Plain Sando - Non-fried':
        'sando-plain-nonfried.jpg',

    'Plain Sando - Fried':
        'sando-plain-fried.jpg',

    'Strawberry Sando - Non-fried':
        'sando-strawberry-nonfried.jpg',

    'Strawberry Sando - Fried':
        'sando-strawberry-fried.jpg',

    'Dubai Chocolate Sando - Non-fried':
        'sando-dubai-nonfried.jpg',

    'Dubai Chocolate Sando - Fried':
        'sando-dubai-fried.jpg',

    'Crème Brûlée Sando - Non-fried':
        'sando-creme-nonfried.jpg',

    'Crème Brûlée Sando - Fried':
        'sando-creme-fried.jpg'
};

// ========================================
// CATEGORY ICONS
// ========================================

const categoryIcons = {
    'Main Dishes': '🍛',
    'Drinks': '🍵',
    'Desserts': '🍡'
};

// ========================================
// NORMALIZE MENU NAMES
// ========================================

function normalizeName(name) {
    return name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[–—]/g, '-')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

const imageMap = Object.fromEntries(
    Object.entries(foodImages).map(
        ([name, file]) => [normalizeName(name), file]
    )
);

// ========================================
// DISPLAY FOOD IMAGES
// ========================================

function decorateMenu() {

    const cards = document.querySelectorAll(
        '#menu .product'
    );

    cards.forEach(card => {

        if (card.dataset.decorated === 'yes') {
            return;
        }

        const nameElement = card.querySelector('strong');

        if (!nameElement) return;

        card.dataset.decorated = 'yes';

        const foodName = nameElement.textContent.trim();

        const imageFile =
            imageMap[normalizeName(foodName)];

        if (imageFile) {

            const image = document.createElement('img');

            image.src = '/kiosk/images/' + imageFile;
            image.alt = foodName;
            image.loading = 'lazy';

            image.onerror = () => {
                console.error(
                    'Unable to load image:',
                    image.src
                );
                image.remove();
            };

            card.prepend(image);

        } else {

            console.warn(
                'No image assigned for:',
                foodName
            );

        }

        // Customize Add button
        const button = card.querySelector('button');

        if (button) {
            button.textContent = '＋ Add to cart';
        }

    });

    // Add category icons
    document.querySelectorAll('#menu h3')
        .forEach(title => {

            if (title.dataset.decorated === 'yes') {
                return;
            }

            const category = title.textContent.trim();

            const icon = categoryIcons[category];

            if (icon) {

                title.dataset.decorated = 'yes';

                title.textContent =
                    icon + '  ' + category;

            }

        });

}

// ========================================
// KEEP IMAGES AFTER MENU REFRESH
// ========================================

const observer = new MutationObserver(decorateMenu);

observer.observe($('menu'), {
    childList: true,
    subtree: true
});

// ========================================
// ORIGINAL SHOPPING CART AND ORDER SYSTEM
// ========================================

makeCart({

    source: 'kiosk',

    onOrder: order => {

        $('receipt').textContent = order.order_no;

    }

});

decorateMenu();
