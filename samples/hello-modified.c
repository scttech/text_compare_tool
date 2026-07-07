#include <stdio.h>

// Compute n! recursively
int factorial(int n) {
    if (n <= 1) {
        return 1;
    }
    return n * factorial(n - 1);
}

int main(void) {
    printf("Factorial table\n");
    int i;
    for (i = 0; i <= 10; i++) {
        printf("factorial(%d) = %d\n", i, factorial(i));
    }
    return 0;
}
