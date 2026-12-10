/* Mobile-specific rendering adjustments for the canvas game. */
(() => {
    const originalDrawImage = CanvasRenderingContext2D.prototype.drawImage;

    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
        if (args.length === 4 && image instanceof HTMLImageElement) {
            const source = image.currentSrc || image.src;
            const isApple = /(?:normal|golden|magnet|clear)-apple\.svg(?:$|[?#])/.test(source);
            const isBasket = /basket(?:-golden|-jade)?\.svg(?:$|[?#])/.test(source);

            if (isApple || isBasket) {
                const mobileScale = window.matchMedia('(max-width: 620px)').matches;
                if (mobileScale) {
                    const factor = isApple
                        ? Math.max(0.62, Math.min(0.76, window.innerWidth / 560))
                        : Math.max(0.74, Math.min(0.86, window.innerWidth / 520));
                    const [x, y, width, height] = args;
                    const scaledWidth = width * factor;
                    const scaledHeight = height * factor;
                    return originalDrawImage.call(
                        this,
                        image,
                        x + (width - scaledWidth) / 2,
                        y + (height - scaledHeight) / 2,
                        scaledWidth,
                        scaledHeight
                    );
                }
            }
        }

        return originalDrawImage.call(this, image, ...args);
    };
})();
