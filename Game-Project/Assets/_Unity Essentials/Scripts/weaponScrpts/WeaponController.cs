using UnityEngine;

public class WeaponController : MonoBehaviour
{
    public GameObject[] weapons; // Assign FistCode, GunCode, etc. in Inspector
    private int currentWeapon = 0;

    void Start()
    {
        EquipWeapon(currentWeapon);
    }

    void Update()
    {
        // Example: 1 for Fist, 2 for Gun
        if (Input.GetKeyDown(KeyCode.Alpha1))
            EquipWeapon(0); //fist
        if (Input.GetKeyDown(KeyCode.Alpha2))
            EquipWeapon(1); //Pistol
    }

    void EquipWeapon(int index)
    {
        // `>=`, not `>`: a valid index runs 0..Length-1, so `index > Length`
        // let index == Length through and indexed one past the end. Harmless
        // while only 0 and 1 are ever passed, but it would have been an
        // IndexOutOfRangeException the moment a third weapon was added.
        if (index < 0 || index >= weapons.Length)
        {
            return;
        }
        for (int i = 0; i < weapons.Length; i++)
        {
            weapons[i].SetActive(i == index);
        }
        currentWeapon = index;
    }
}